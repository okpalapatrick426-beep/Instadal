// ─────────────────────────────────────────────────────────────────────────────
// lib/whatsapp.ts — Instadal WhatsApp Cloud API helper
//
// Uses Meta's WhatsApp Cloud API (free, official, no third-party relay).
// Setup: https://developers.facebook.com/docs/whatsapp/cloud-api/get-started
//
// Required env vars:
//   WA_PHONE_NUMBER_ID  — your WhatsApp Business phone number ID (from Meta)
//   WA_ACCESS_TOKEN     — permanent system user token from Meta Business Manager
//   WA_VERIFY_TOKEN     — any secret string you set; used for webhook verification
//
// How it works:
//   - sendWA(to, text) sends a plain text message to any WhatsApp number
//   - sendWATemplate(to, templateName, components) sends a pre-approved template
//   - All Nigerian numbers are normalised to 234XXXXXXXXXX format automatically
// ─────────────────────────────────────────────────────────────────────────────

const API_VERSION = 'v20.0';

export function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234')) return digits;
  if (digits.startsWith('0'))   return '234' + digits.slice(1);
  return '234' + digits;
}

async function waPost(endpoint: string, body: object) {
  const phoneId = process.env.WA_PHONE_NUMBER_ID;
  const token   = process.env.WA_ACCESS_TOKEN;
  if (!phoneId || !token) {
    console.error('[WA] WA_PHONE_NUMBER_ID or WA_ACCESS_TOKEN not set');
    return { ok: false, error: 'WhatsApp not configured' };
  }

  const url = `https://graph.facebook.com/${API_VERSION}/${phoneId}/messages`;
  try {
    const r = await fetch(url, {
      method:  'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body:    JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error('[WA] API error:', data);
      return { ok: false, error: data?.error?.message || 'WA send failed' };
    }
    return { ok: true, data };
  } catch (e: any) {
    console.error('[WA] Network error:', e.message);
    return { ok: false, error: e.message };
  }
}

export async function sendWA(to: string, text: string) {
  return waPost('', {
    messaging_product: 'whatsapp',
    recipient_type:    'individual',
    to:                normalisePhone(to),
    type:              'text',
    text:              { preview_url: false, body: text },
  });
}

export async function sendWAInteractive(
  to: string,
  body: string,
  buttons: Array<{ id: string; title: string }>,
  headerText?: string
) {
  return waPost('', {
    messaging_product: 'whatsapp',
    recipient_type:    'individual',
    to:                normalisePhone(to),
    type:              'interactive',
    interactive: {
      type: 'button',
      ...(headerText ? { header: { type: 'text', text: headerText } } : {}),
      body: { text: body },
      action: {
        buttons: buttons.slice(0, 3).map(b => ({
          type:  'reply',
          reply: { id: b.id, title: b.title.slice(0, 20) },
        })),
      },
    },
  });
}

export async function sendWAList(
  to: string,
  bodyText: string,
  buttonLabel: string,
  sections: Array<{ title: string; rows: Array<{ id: string; title: string; description?: string }> }>,
  headerText?: string
) {
  return waPost('', {
    messaging_product: 'whatsapp',
    recipient_type:    'individual',
    to:                normalisePhone(to),
    type:              'interactive',
    interactive: {
      type: 'list',
      ...(headerText ? { header: { type: 'text', text: headerText } } : {}),
      body:   { text: bodyText },
      action: { button: buttonLabel, sections },
    },
  });
}
