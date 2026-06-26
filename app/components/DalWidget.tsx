"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../CartContext';
import { track } from '../../lib/trackEvent';

// ─────────────────────────────────────────────────────────────────────────────
// SUPER DAL v2 — AI food companion with:
//   • Voice input (MediaRecorder → Groq Whisper)
//   • Image/photo input (send food photo, Dal identifies & finds it)
//   • Order tracking ("where's my food?")
//   • Vendor cards with photos in Dal's replies
//   • Complaints & refund handler → escalates to WhatsApp bot
//   • Web search context (Google via SerpAPI for menu/price queries)
//   • WhatsApp bot handoff for complex issues
//   • Persistent multi-session chat history
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "What's good for lunch? 🍽️",
  "I have ₦1,500 — what fits?",
  "Something spicy 🌶️",
  "Where's my order?",
  "I want to complain 😤",
  "Surprise me!",
];

const SESSIONS_KEY = 'instadal_dal_sessions';
const MAX_SESSIONS = 20;

function loadSessions() {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function saveSessions(sessions: any[]) {
  try { localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS))); } catch {}
}
function makeSessionId() {
  return 'dal_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}
function titleFromMessages(messages: any[]) {
  const firstUser = messages.find((m: any) => m.role === 'user');
  if (!firstUser) return 'New chat';
  const text = (firstUser.text || firstUser.content || '').trim();
  return text.length > 32 ? text.slice(0, 32) + '…' : text || 'Voice/Photo message';
}
function relativeTime(ts: number) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return min + 'm ago';
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + 'h ago';
  return Math.floor(hr / 24) + 'd ago';
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2 justify-start">
      <div className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0 text-white font-black text-[10px]">D</div>
      <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
        {[0, 150, 300].map(d => (
          <div key={d} className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: d + 'ms' }} />
        ))}
      </div>
    </div>
  );
}

// Render Dal's reply — supports vendor cards embedded as JSON blocks
function DalMessage({ content, vendors }: { content: string; vendors: any[] }) {
  // Dal can embed vendor cards like: {{VENDOR_CARD:vendor_id}}
  const vendorMap: Record<string, any> = {};
  vendors.forEach(v => { vendorMap[String(v.id)] = v; });

  const parts = content.split(/({{VENDOR_CARD:[^}]+}})/g);
  return (
    <div className="space-y-2">
      {parts.map((part, i) => {
        const match = part.match(/{{VENDOR_CARD:([^}]+)}}/);
        if (match) {
          const v = vendorMap[match[1]];
          if (!v) return null;
          return (
            <div key={i} className="bg-gray-50 border border-gray-200 rounded-xl overflow-hidden">
              {v.image_url && (
                <img src={v.image_url} alt={v.name} className="w-full h-24 object-cover" onError={(e: any) => { e.target.style.display = 'none'; }} />
              )}
              <div className="px-3 py-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-gray-900">{v.name}</p>
                  <span className={
                    'text-[9px] font-black px-1.5 py-0.5 rounded-full ' +
                    (v.status === 'open' ? 'bg-green-100 text-green-700' :
                     v.status === 'closing_soon' ? 'bg-amber-100 text-amber-700' :
                     'bg-red-100 text-red-700')
                  }>{v.status === 'closing_soon' ? 'Closing soon' : v.status}</span>
                </div>
                <p className="text-[10px] text-gray-500">{v.category} · ~{v.prep_time_minutes || 25}min</p>
                {v.products && v.products.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {v.products.slice(0, 3).map((p: any) => (
                      <span key={p.id} className="text-[9px] bg-orange-50 text-orange-700 border border-orange-100 rounded-full px-2 py-0.5 font-bold">
                        {p.name} ₦{(p.customer_price || 0).toLocaleString()}
                      </span>
                    ))}
                    {v.products.length > 3 && (
                      <span className="text-[9px] text-gray-400 py-0.5">+{v.products.length - 3} more</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        }
        return part ? (
          <p key={i} className="text-xs leading-relaxed" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{part}</p>
        ) : null;
      })}
    </div>
  );
}

export default function DalWidget({ vendors = [], city = '', locationSource = 'unknown', closedCount = 0 }: {
  vendors?: any[];
  city?: string;
  locationSource?: string;
  closedCount?: number;
}) {
  const router = useRouter();
  const { addToCart } = useCart();

  const [open,        setOpen]        = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sessions,    setSessions]    = useState<any[]>([]);
  const [activeId,    setActiveId]    = useState<string | null>(null);
  const [messages,    setMessages]    = useState<any[]>([]);
  const [pendingOrder, setPendingOrder] = useState<any>(null);
  const [input,       setInput]       = useState('');
  const [loading,     setLoading]     = useState(false);
  const [pulse,       setPulse]       = useState(false);

  // Voice recording
  const [recording,     setRecording]     = useState(false);
  const [audioLoading,  setAudioLoading]  = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef   = useRef<Blob[]>([]);

  // Image upload
  const [imagePreview,   setImagePreview]  = useState<string | null>(null);
  const [imagePending,   setImagePending]  = useState<string | null>(null); // base64 to send
  const fileInputRef = useRef<HTMLInputElement>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setSessions(loadSessions()); }, []);
  useEffect(() => { const t = setTimeout(() => setPulse(true), 8000); return () => clearTimeout(t); }, []);
  useEffect(() => { if (open) setPulse(false); }, [open]);

  useEffect(() => {
    if (!open) return;
    if (activeId) return;
    const loaded = loadSessions();
    setSessions(loaded);
    if (loaded.length > 0) {
      const most = loaded[0];
      setActiveId(most.id);
      setMessages(most.messages);
    } else {
      startNewChat();
    }
  }, [open]); // eslint-disable-line

  useEffect(() => {
    if (!activeId || messages.length === 0) return;
    setSessions(prev => {
      const updated = prev.map(s =>
        s.id === activeId
          ? { ...s, messages, title: titleFromMessages(messages), updatedAt: Date.now() }
          : s
      );
      updated.sort((a: any, b: any) => b.updatedAt - a.updatedAt);
      saveSessions(updated);
      return updated;
    });
  }, [messages, activeId]);

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (open && !showHistory && inputRef.current) {
      setTimeout(() => inputRef.current && inputRef.current.focus(), 300);
    }
  }, [open, showHistory]);

  function buildGreeting() {
    const noOpen = vendors.length === 0;
    const allClosed = noOpen && closedCount > 0;
    if (allClosed) return `Hey! I'm Dal 👋 — ${city ? 'vendors in ' + city : 'vendors here'} are closed right now, but I can help you schedule for later. What are you craving?`;
    if (noOpen)    return `Hey! I'm Dal 👋 — no vendors in ${city || 'this area'} yet. We're growing fast! Try switching city, or check back soon.`;
    if (locationSource === 'gps' && city) return `Hey! I'm Dal 👋 — locked in on ${city} from your GPS. I know every vendor and menu here. What should we eat? 😋`;
    if (locationSource === 'manual' && city) return `Hey! I'm Dal 👋 — your ${city} food guide. Every vendor, every menu, right now. What are you feeling?`;
    return `Hey! I'm Dal 👋 — your personal Instadal food guide. I can help you order, track your food, handle complaints, or just help you decide what to eat. What's up?`;
  }

  function startNewChat() {
    const id = makeSessionId();
    const greeting = { role: 'assistant', text: buildGreeting() };
    const newSession = { id, title: 'New chat', messages: [greeting], updatedAt: Date.now() };
    setSessions(prev => {
      const updated = [newSession, ...prev].slice(0, MAX_SESSIONS);
      saveSessions(updated);
      return updated;
    });
    setActiveId(id);
    setMessages([greeting]);
    setPendingOrder(null);
    setShowHistory(false);
  }

  function switchToSession(session: any) {
    setActiveId(session.id);
    setMessages(session.messages);
    setPendingOrder(null);
    setShowHistory(false);
  }

  function deleteSession(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    setSessions(prev => {
      const updated = prev.filter(s => s.id !== id);
      saveSessions(updated);
      return updated;
    });
    if (id === activeId) {
      setActiveId(null);
      setMessages([]);
      setTimeout(() => startNewChat(), 0);
    }
  }

  // ── VOICE RECORDING ──────────────────────────────────────────────────────────
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      audioChunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setAudioLoading(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, 'voice.webm');
          const res = await fetch('/api/voice', { method: 'POST', body: fd });
          const data = await res.json();
          if (data.transcript) {
            sendMessage('🎤 ' + data.transcript);
          } else {
            addSystemMsg("Couldn't catch that — try speaking a bit closer to the mic!");
          }
        } catch {
          addSystemMsg("Voice error. Try typing instead.");
        } finally {
          setAudioLoading(false);
        }
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setRecording(true);
    } catch {
      addSystemMsg("Mic access denied. Please allow microphone access and try again.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  // ── IMAGE UPLOAD ─────────────────────────────────────────────────────────────
  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { addSystemMsg("Image too large (max 5MB)."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      setImagePreview(reader.result as string);
      setImagePending(base64);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  function addSystemMsg(text: string) {
    setMessages(prev => [...prev, { role: 'assistant', text }]);
  }

  // ── SEND MESSAGE ─────────────────────────────────────────────────────────────
  const sendMessage = async (text?: string) => {
    const userText = (text || input).trim();
    if ((!userText && !imagePending) || loading) return;

    setInput('');
    setPendingOrder(null);

    // Build the user message object
    const userMsg: any = { role: 'user', text: userText || '📷 [Image]' };
    if (imagePending) {
      userMsg.image = imagePending;
      userMsg.imagePreview = imagePreview;
    }
    setImagePreview(null);
    setImagePending(null);

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setLoading(true);

    track('dal_message', { searchQuery: userText, city, meta: { sessionId: activeId, hasImage: !!userMsg.image, isVoice: userText.startsWith('🎤') } });

    // Convert messages to API format
    const apiMessages = newMessages.map(m => {
      const base: any = { role: m.role, content: m.text || m.content || '' };
      if (m.image) base.image = m.image; // base64 for vision
      return base;
    });

    try {
      const res = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          vendors,
          city,
          locationSource,
          closedCount,
          sessionId: activeId,
          nickname: localStorage.getItem('instadal_nickname') || '',
          phone: JSON.parse(localStorage.getItem('instadal_customer_details') || '{}').phone || '',
        }),
      });

      const data = await res.json();
      const reply = res.ok && data.reply ? data.reply : (data.error || 'Sorry, had a hiccup. Try again!');

      // Word-by-word reveal
      const words = reply.split(' ');
      let revealed = '';
      setMessages(prev => [...prev, { role: 'assistant', text: '' }]);
      for (let i = 0; i < words.length; i++) {
        revealed += (i === 0 ? '' : ' ') + words[i];
        const snapshot = revealed;
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: 'assistant', text: snapshot };
          return updated;
        });
        await new Promise(r => setTimeout(r, 14));
      }

      if (res.ok && data.order?.items?.length > 0) setPendingOrder(data.order);

      // If Dal wants to hand off to WhatsApp bot
      if (res.ok && data.whatsappHandoff) {
        const waNum = data.whatsappHandoff;
        setTimeout(() => {
          setMessages(prev => [...prev, {
            role: 'assistant',
            text: '💬 I\'ve prepared everything for our support team. Tap below to continue on WhatsApp where a real person can help you further.',
            whatsappLink: `https://wa.me/${waNum}?text=${encodeURIComponent(data.whatsappMessage || 'Hi, I need help with my Instadal order.')}`,
          }]);
        }, 500);
      }

      // Order tracking result
      if (res.ok && data.trackedOrder) {
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            trackedOrder: data.trackedOrder,
          };
          return updated;
        });
      }

    } catch {
      addSystemMsg("Can't connect right now. Check your internet and try again!");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const handleReviewCheckout = () => {
    if (!pendingOrder) return;
    pendingOrder.items.forEach((item: any) => addToCart(item));
    setPendingOrder(null);
    setOpen(false);
    router.push('/checkout');
  };

  const orderTotal = pendingOrder
    ? pendingOrder.items.reduce((sum: number, i: any) => sum + (i.price || 0), 0)
    : 0;

  // ── STATUS BADGE ──────────────────────────────────────────────────────────────
  const activeVendorCount = vendors.length;

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[160] flex items-end justify-end pointer-events-none">
          <div className="absolute inset-0 bg-gray-950/40 backdrop-blur-[2px] pointer-events-auto" onClick={() => setOpen(false)} />

          <div
            className="relative pointer-events-auto w-full max-w-[430px] mx-auto sm:mx-4 sm:mb-6 rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
            style={{ height: 'min(680px, 92vh)', background: '#fafafa', boxShadow: '0 -4px 40px rgba(0,0,0,0.18)' }}
          >
            {/* ── HEADER ──────────────────────────────────────────────────────── */}
            <div className="bg-black px-4 py-3 flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center shrink-0 relative">
                <span className="text-white font-black text-sm">D</span>
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 border-2 border-black" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-white font-black text-sm leading-none">Dal</p>
                  <span className="text-[9px] font-black text-orange-400 bg-orange-500/10 border border-orange-500/20 rounded-full px-1.5 py-0.5">AI</span>
                </div>
                <p className="text-gray-400 text-[10px] mt-0.5">
                  {activeVendorCount > 0
                    ? `${activeVendorCount} vendor${activeVendorCount > 1 ? 's' : ''} open in ${city || 'your city'}`
                    : `Instadal AI · ${city || 'your city'}`}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setShowHistory(h => !h)} className={'w-8 h-8 rounded-full flex items-center justify-center transition-colors ' + (showHistory ? 'bg-orange-500 text-white' : 'bg-white/10 text-gray-400 hover:text-white')} title="Chat history">
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
                </button>
                <button onClick={startNewChat} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors" title="New chat">
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                </button>
                <button onClick={() => setOpen(false)} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors text-lg font-black">×</button>
              </div>
            </div>
            <div className="h-0.5 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 shrink-0" />

            {/* ── HISTORY PANEL ───────────────────────────────────────────────── */}
            {showHistory ? (
              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider px-1 pb-1">Your conversations</p>
                {sessions.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-8">No past chats yet.</p>
                ) : sessions.map(s => (
                  <div key={s.id} onClick={() => switchToSession(s)}
                    className={'group flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ' +
                      (s.id === activeId ? 'bg-orange-50 border border-orange-200' : 'bg-white border border-gray-100 hover:border-gray-200')}>
                    <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-[10px] font-black shrink-0">D</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">{s.title}</p>
                      <p className="text-[10px] text-gray-400">{relativeTime(s.updatedAt)}</p>
                    </div>
                    <button onClick={e => deleteSession(s.id, e)} className="text-gray-300 hover:text-red-400 transition-colors font-black text-sm shrink-0 opacity-0 group-hover:opacity-100">✕</button>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {/* ── MESSAGES ────────────────────────────────────────────────── */}
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                  {messages.map((msg, i) => (
                    <div key={i} className={'flex items-end gap-2 ' + (msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                      {msg.role === 'assistant' && (
                        <div className="w-7 h-7 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center shrink-0 text-white font-black text-[10px]">D</div>
                      )}
                      <div className={'max-w-[82%] ' + (msg.role === 'user' ? '' : '')}>
                        {/* User image preview */}
                        {msg.imagePreview && (
                          <div className="mb-1 rounded-xl overflow-hidden">
                            <img src={msg.imagePreview} alt="Sent" className="max-h-32 rounded-xl object-cover" />
                          </div>
                        )}
                        {msg.role === 'user' ? (
                          <div className="bg-orange-500 text-white rounded-2xl rounded-br-sm px-4 py-3 text-xs leading-relaxed font-medium" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {msg.text}
                          </div>
                        ) : (
                          <div className="bg-white border border-gray-100 text-gray-800 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
                            <DalMessage content={msg.text || ''} vendors={vendors} />
                            {/* Order tracking card */}
                            {msg.trackedOrder && (
                              <div className="mt-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
                                <div className="flex items-center gap-2 mb-2">
                                  <div className={
                                    'w-2 h-2 rounded-full ' +
                                    (msg.trackedOrder.status === 'delivered' ? 'bg-green-500' :
                                     msg.trackedOrder.status === 'on_the_way' ? 'bg-blue-500 animate-pulse' :
                                     msg.trackedOrder.status === 'ready' ? 'bg-amber-500' : 'bg-orange-500 animate-pulse')
                                  } />
                                  <p className="text-[10px] font-black text-gray-700 uppercase tracking-wider">
                                    {msg.trackedOrder.status === 'pending' ? 'Being prepared' :
                                     msg.trackedOrder.status === 'confirmed' ? 'Confirmed' :
                                     msg.trackedOrder.status === 'ready' ? 'Ready for pickup' :
                                     msg.trackedOrder.status === 'on_the_way' ? '🛵 On the way!' :
                                     msg.trackedOrder.status === 'delivered' ? '✅ Delivered' :
                                     msg.trackedOrder.status}
                                  </p>
                                </div>
                                <p className="text-[10px] text-gray-500">Order #{msg.trackedOrder.order_code}</p>
                                <p className="text-[10px] text-gray-500">₦{Number(msg.trackedOrder.total_amount).toLocaleString()} · {msg.trackedOrder.delivery_address?.slice(0, 40)}…</p>
                              </div>
                            )}
                            {/* WhatsApp handoff button */}
                            {msg.whatsappLink && (
                              <a href={msg.whatsappLink} target="_blank" rel="noopener noreferrer"
                                className="mt-3 flex items-center gap-2 bg-green-500 hover:bg-green-400 text-white text-xs font-black px-4 py-2.5 rounded-xl transition-colors">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                                Continue on WhatsApp
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {(loading || audioLoading) && <TypingIndicator />}

                  {/* ── CHECKOUT CARD ───────────────────────────────────────── */}
                  {pendingOrder && !loading && (
                    <div className="flex items-end gap-2 justify-start">
                      <div className="w-7 h-7 shrink-0" />
                      <div className="bg-white border-2 border-orange-200 rounded-2xl p-4 max-w-[87%] shadow-sm">
                        <p className="text-[10px] font-black text-orange-600 uppercase tracking-wider mb-2">Ready to order</p>
                        <div className="space-y-1.5 mb-3">
                          {pendingOrder.items.map((item: any, idx: number) => (
                            <div key={idx} className="flex justify-between text-xs">
                              <span className="text-gray-700 font-medium truncate pr-2">{item.name}</span>
                              <span className="text-gray-900 font-black shrink-0">₦{(item.price || 0).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between text-xs font-black text-gray-900 border-t border-dashed border-gray-200 pt-2 mb-3">
                          <span>Total</span>
                          <span className="text-orange-600">₦{orderTotal.toLocaleString()}</span>
                        </div>
                        <button onClick={handleReviewCheckout} className="w-full bg-orange-500 hover:bg-orange-400 text-white font-black text-xs py-2.5 rounded-xl transition-colors">
                          Review & Checkout →
                        </button>
                      </div>
                    </div>
                  )}

                  <div ref={bottomRef} />
                </div>

                {/* ── IMAGE PREVIEW BAR ────────────────────────────────────── */}
                {imagePreview && (
                  <div className="px-4 pb-2 shrink-0 flex items-center gap-2">
                    <div className="relative">
                      <img src={imagePreview} alt="Preview" className="h-16 w-16 object-cover rounded-xl border-2 border-orange-300" />
                      <button
                        onClick={() => { setImagePreview(null); setImagePending(null); }}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-gray-900 text-white rounded-full text-[10px] font-black flex items-center justify-center"
                      >×</button>
                    </div>
                    <p className="text-[10px] text-gray-500">Image ready — add a message or just send!</p>
                  </div>
                )}

                {/* ── SUGGESTION CHIPS ─────────────────────────────────────── */}
                {messages.length <= 1 && !loading && (
                  <div className="px-4 pb-2 flex gap-2 overflow-x-auto scrollbar-none shrink-0">
                    {SUGGESTIONS.map(s => (
                      <button key={s} onClick={() => sendMessage(s)}
                        className="text-[10px] font-black text-orange-600 bg-orange-50 border border-orange-100 px-3 py-1.5 rounded-full whitespace-nowrap hover:bg-orange-100 transition-colors shrink-0">
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {/* ── INPUT BAR ────────────────────────────────────────────── */}
                <div className="px-3 py-3 border-t border-gray-100 bg-white flex items-end gap-2 shrink-0">
                  {/* Image attach */}
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageSelect} />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-colors shrink-0"
                    title="Send a food photo"
                  >
                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                      <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
                    </svg>
                  </button>

                  {/* Text input */}
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={recording ? '🔴 Recording… tap mic to stop' : 'Ask Dal anything…'}
                    rows={1}
                    disabled={recording || audioLoading}
                    className="flex-1 bg-gray-50 border border-gray-100 rounded-2xl px-4 py-2.5 text-xs text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-300 resize-none leading-relaxed disabled:opacity-50"
                    style={{ maxHeight: '80px', overflowY: 'auto' }}
                  />

                  {/* Voice button */}
                  <button
                    onPointerDown={startRecording}
                    onPointerUp={stopRecording}
                    onPointerLeave={stopRecording}
                    disabled={audioLoading}
                    className={
                      'w-9 h-9 rounded-full flex items-center justify-center transition-all shrink-0 ' +
                      (recording ? 'bg-red-500 scale-110 shadow-lg shadow-red-500/40' :
                       audioLoading ? 'bg-gray-300' :
                       'bg-gray-100 text-gray-500 hover:bg-gray-200')
                    }
                    title="Hold to record voice"
                  >
                    {audioLoading ? (
                      <div className="w-3.5 h-3.5 rounded-full border-2 border-gray-500 border-t-transparent animate-spin" />
                    ) : (
                      <svg width="15" height="15" fill="none" stroke={recording ? 'white' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>
                      </svg>
                    )}
                  </button>

                  {/* Send button */}
                  <button
                    onClick={() => sendMessage()}
                    disabled={(!input.trim() && !imagePending) || loading || recording}
                    className="w-9 h-9 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
                  >
                    <svg width="16" height="16" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                      <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
                    </svg>
                  </button>
                </div>

                {/* Voice hint */}
                {!recording && (
                  <p className="text-center text-[9px] text-gray-400 pb-1.5 shrink-0">Hold 🎤 to speak · 📷 for food photos · Ask in Pidgin or English</p>
                )}
                {recording && (
                  <p className="text-center text-[9px] text-red-500 font-black pb-1.5 shrink-0 animate-pulse">🔴 Recording… release mic to send</p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── FLOATING TRIGGER ─────────────────────────────────────────────────── */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-4 z-[150] flex items-center gap-2.5 transition-all"
          style={{ filter: 'drop-shadow(0 4px 24px rgba(234,88,12,0.45))' }}
        >
          {pulse && <span className="absolute inset-0 rounded-full animate-ping bg-orange-500 opacity-30" />}
          <div className={
            'relative flex items-center gap-2.5 bg-gradient-to-br from-orange-500 to-orange-600 text-white rounded-full transition-all ' +
            (pulse ? 'px-4 py-3' : 'w-14 h-14 justify-center')
          }>
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <span className="font-black text-sm">D</span>
            </div>
            {pulse && (
              <div className="text-left">
                <p className="font-black text-xs leading-none">Ask Dal</p>
                <p className="text-orange-200 text-[9px] mt-0.5 leading-none">Voice · Photos · Orders</p>
              </div>
            )}
          </div>
        </button>
      )}
    </>
  );
}
