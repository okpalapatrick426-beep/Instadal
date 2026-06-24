export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/voice
//
// Customer uploads a voice note (webm/mp3/mp4/wav, max 10MB).
// Step 1: Transcribe via Groq Whisper (free, fast, multilingual)
// Step 2: Return transcript so Dal can extract intent and build cart
//
// Client flow:
//   1. User records voice note in browser (MediaRecorder API)
//   2. POST blob to /api/voice with city param
//   3. Response: { transcript: "I want jollof rice and chicken" }
//   4. Client injects transcript as user message into Dal
//   5. Dal processes it like a text order
//
// Supports: English, Pidgin, Igbo-accented English (Whisper handles naturally)
// ─────────────────────────────────────────────────────────────────────────────

const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('voice:' + ip, { windowMs: 60_000, max: 10 })) {
    return NextResponse.json({ error: 'Too many voice requests. Wait a minute.' }, { status: 429 });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Voice ordering temporarily unavailable.' }, { status: 500 });

  let formData: FormData;
  try { formData = await req.formData(); }
  catch { return NextResponse.json({ error: 'Invalid audio upload.' }, { status: 400 }); }

  const file = formData.get('audio') as File | null;
  if (!file) return NextResponse.json({ error: 'No audio file received.' }, { status: 400 });
  if (file.size > MAX_SIZE_BYTES) return NextResponse.json({ error: 'Audio too large (max 10MB).' }, { status: 413 });

  // Forward to Groq Whisper
  const groqForm = new FormData();
  groqForm.append('file', file, file.name || 'audio.webm');
  groqForm.append('model', 'whisper-large-v3-turbo');
  groqForm.append('response_format', 'json');
  groqForm.append('language', 'en'); // force English; remove for auto-detect

  try {
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}` },
      body: groqForm,
    });

    if (!r.ok) {
      const e = await r.text();
      console.error('[Voice] Groq Whisper error:', e);
      return NextResponse.json({ error: 'Could not transcribe audio. Please speak clearly and try again.' }, { status: 502 });
    }

    const data = await r.json();
    const transcript = (data.text || '').trim();

    if (!transcript) return NextResponse.json({ error: 'Could not understand the audio. Please try again.' }, { status: 422 });

    return NextResponse.json({ transcript });
  } catch (err: any) {
    console.error('[Voice] Error:', err.message);
    return NextResponse.json({ error: 'Voice ordering failed. Please try again.' }, { status: 500 });
  }
}
