"use client";
import { useState, useRef, useEffect } from 'react';

// ── SVG icons — no emojis anywhere ──────────────────────────────────────────
const SendIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
  </svg>
);
const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);
const ChatIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
  </svg>
);
const WhatsAppIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);
const CartIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
  </svg>
);
const PackageIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/>
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
    <polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>
  </svg>
);

type Msg = { role: 'user' | 'assistant'; text: string; order?: any; wa?: { phone: string; message: string } };

const QUICK_SUGGESTIONS = [
  "What can I order right now?",
  "Find me something under \u20a63,000",
  "What's popular today?",
  "Track my order",
];

export default function DalFloating() {
  const [open, setOpen]         = useState(false);
  const [msgs, setMsgs]         = useState<Msg[]>([
    { role: 'assistant', text: "Hi, I'm Dal — Instadal's AI assistant. What would you like to order today?" }
  ]);
  const [input, setInput]       = useState('');
  const [loading, setLoading]   = useState(false);
  const bottomRef               = useRef<HTMLDivElement>(null);
  const inputRef                = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 50);
    }
  }, [msgs, open]);

  const getCity = () => {
    try { return localStorage.getItem('instadal_city') || ''; } catch { return ''; }
  };

  const send = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;
    setInput('');

    const userMsg: Msg = { role: 'user', text };
    const history = [...msgs, userMsg];
    setMsgs(history);
    setLoading(true);

    try {
      const city = getCity();
      const res = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.map(m => ({ role: m.role, content: m.text })),
          city,
          locationSource: city ? 'manual' : 'unknown',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        const errMsg = res.status === 429
          ? "You're sending messages too fast. Give me a moment."
          : res.status === 503 || res.status === 502
          ? "I'm having trouble connecting right now. Please try again in a moment."
          : data.error || "I ran into an issue. Please try again.";
        setMsgs(m => [...m, { role: 'assistant', text: errMsg }]);
        setLoading(false);
        return;
      }

      const reply = data.reply || "I didn't catch that. Could you try again?";
      const assistantMsg: Msg = {
        role: 'assistant',
        text: reply,
        order: data.order || null,
        wa: data.whatsappHandoff ? { phone: data.whatsappHandoff, message: data.whatsappMessage || '' } : undefined,
      };
      setMsgs(m => [...m, assistantMsg]);

      // If Dal built a cart — redirect after a short delay
      if (data.order?.items?.length > 0) {
        const city = getCity();
        const cartParam = encodeURIComponent(JSON.stringify(
          data.order.items.map((i: any) => ({ id: i.id, qty: 1 }))
        ));
        setTimeout(() => {
          window.location.href = `/checkout?city=${encodeURIComponent(city || 'Awka')}&cart=${cartParam}`;
        }, 2000);
      }

    } catch {
      setMsgs(m => [...m, { role: 'assistant', text: "Connection failed. Please check your internet and try again." }]);
    }

    setLoading(false);
  };

  const isFirstMsg = msgs.length === 1;

  return (
    <>
      {/* Bubble toggle */}
      <button
        data-dal-toggle
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close Dal AI' : 'Open Dal AI'}
        className="fixed bottom-5 right-5 z-50 w-14 h-14 bg-orange-500 hover:bg-orange-400 active:scale-95 rounded-full shadow-xl shadow-orange-900/30 flex items-center justify-center transition-all text-white"
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>

      {/* Panel */}
      {open && (
        <div
          className="fixed bottom-24 right-4 z-50 flex flex-col bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
          style={{ width: 'min(390px, calc(100vw - 2rem))', height: '500px' }}
        >
          {/* Header */}
          <div className="bg-orange-500 px-4 py-3 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 bg-white/20 rounded-full flex items-center justify-center font-black text-white text-sm shrink-0">D</div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-black text-sm leading-tight">Dal</p>
              <p className="text-orange-100 text-[10px] truncate">Instadal AI — online now</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-white/70 hover:text-white p-1 shrink-0">
              <CloseIcon />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-gray-50">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} items-end gap-2`}>
                {m.role === 'assistant' && (
                  <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px] shrink-0">D</div>
                )}
                <div className={`max-w-[82%] space-y-2`}>
                  <div className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-orange-500 text-white rounded-br-sm'
                      : 'bg-white border border-gray-100 text-gray-800 rounded-bl-sm shadow-sm'
                  }`}>
                    {m.text.split('\n').map((line, j) => (
                      <p key={j} className={j > 0 && line ? 'mt-1' : j > 0 ? 'mt-0.5' : ''}>{line || '\u00A0'}</p>
                    ))}
                  </div>

                  {/* Cart CTA */}
                  {m.order?.items?.length > 0 && (
                    <button
                      onClick={() => {
                        const city = getCity();
                        const cartParam = encodeURIComponent(JSON.stringify(m.order.items.map((i: any) => ({ id: i.id, qty: 1 }))));
                        window.location.href = `/checkout?city=${encodeURIComponent(city || 'Awka')}&cart=${cartParam}`;
                      }}
                      className="flex items-center gap-2 bg-orange-500 hover:bg-orange-400 text-white text-xs font-black px-3 py-2 rounded-xl transition-colors w-full"
                    >
                      <CartIcon />
                      Go to checkout
                    </button>
                  )}

                  {/* WhatsApp CTA */}
                  {m.wa && (
                    <a
                      href={`https://wa.me/${m.wa.phone}?text=${encodeURIComponent(m.wa.message)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 bg-green-500 hover:bg-green-400 text-white text-xs font-black px-3 py-2 rounded-xl transition-colors w-full"
                    >
                      <WhatsAppIcon />
                      Continue on WhatsApp
                    </a>
                  )}
                </div>
              </div>
            ))}

            {/* Typing */}
            {loading && (
              <div className="flex items-end gap-2">
                <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px] shrink-0">D</div>
                <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex gap-1 shadow-sm">
                  {[0, 150, 300].map(d => (
                    <div key={d} className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </div>
            )}

            {/* Quick suggestions — first message only */}
            {isFirstMsg && !loading && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_SUGGESTIONS.map(q => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="text-[11px] bg-white border border-gray-200 text-gray-600 px-2.5 py-1.5 rounded-full hover:border-orange-300 hover:text-orange-600 transition-colors shadow-sm"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="p-3 bg-white border-t border-gray-100 flex gap-2 shrink-0">
            <input
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Ask Dal anything..."
              disabled={loading}
              className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-orange-400 placeholder-gray-400 disabled:opacity-50"
            />
            <button
              onClick={() => send()}
              disabled={!input.trim() || loading}
              className="w-9 h-9 bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-full flex items-center justify-center transition-colors text-white shrink-0"
            >
              <SendIcon />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
