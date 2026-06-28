"use client";
import { useState, useRef, useEffect } from 'react';

export default function DalFloating() {
  const [open, setOpen]       = useState(false);
  const [messages, setMessages] = useState<{ role: string; text: string }[]>([
    { role: 'assistant', text: "Hi! I'm Dal 👋\nWetin you wan chop? Ask me anything or tell me what you're craving!" }
  ]);
  const [input, setInput]   = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [messages, open]);

  // Read city from localStorage (set by homepage)
  const getCity = () => {
    try { return localStorage.getItem('instadal_city') || ''; } catch { return ''; }
  };

  const send = async (text?: string) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    setInput('');

    const userMsg = { role: 'user', text: msg };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setLoading(true);

    try {
      const city = getCity();
      const res = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updated.map(m => ({ role: m.role, content: m.text })),
          city,
          locationSource: city ? 'manual' : 'unknown',
        }),
      });

      if (!res.ok) throw new Error('API error');
      const data = await res.json();

      // Dal returns { reply, order, trackedOrder, whatsappHandoff }
      const reply = data.reply || data.error || "I no hear you well. Try again!";
      setMessages(m => [...m, { role: 'assistant', text: reply }]);

      // If Dal built a cart, redirect to checkout
      if (data.order?.items?.length > 0) {
        const cartParam = encodeURIComponent(JSON.stringify(
          data.order.items.map((i: any) => ({ id: i.id, qty: 1 }))
        ));
        const cityParam = encodeURIComponent(city || 'Awka');
        setTimeout(() => {
          window.location.href = `/checkout?city=${cityParam}&cart=${cartParam}`;
        }, 1500);
      }

      // WhatsApp handoff
      if (data.whatsappHandoff && data.whatsappMessage) {
        setTimeout(() => {
          window.open(`https://wa.me/${data.whatsappHandoff}?text=${encodeURIComponent(data.whatsappMessage)}`, '_blank');
        }, 1000);
      }

    } catch {
      setMessages(m => [...m, { role: 'assistant', text: "Something went wrong 😅 Try again!" }]);
    }
    setLoading(false);
  };

  const QUICK = [
    "What's good for lunch? 🍽",
    "Find rice under ₦3k",
    "Something spicy 🌶",
    "Track my order",
  ];

  const isFirstMessage = messages.length === 1;

  return (
    <>
      {/* Toggle bubble */}
      <button
        data-dal-toggle
        onClick={() => setOpen(o => !o)}
        className="fixed bottom-5 right-5 z-50 w-14 h-14 bg-orange-500 hover:bg-orange-400 rounded-full shadow-2xl shadow-orange-900/40 flex items-center justify-center transition-all active:scale-95"
        aria-label="Open Dal AI"
      >
        {open
          ? <svg width="20" height="20" fill="none" stroke="white" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
          : <span className="text-white font-black text-xl">D</span>
        }
      </button>

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-24 right-4 z-50 flex flex-col bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden"
          style={{ width: 'min(380px, calc(100vw - 2rem))', height: '480px' }}
        >
          {/* Header */}
          <div className="bg-orange-500 px-4 py-3 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 bg-white/20 rounded-full flex items-center justify-center text-white font-black">D</div>
            <div className="flex-1">
              <p className="text-white font-black text-sm leading-tight">Dal AI</p>
              <p className="text-orange-100 text-[10px]">Instadal · Always online ●</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-white/60 hover:text-white p-1">
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-gray-50">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} items-end gap-1.5`}>
                {m.role === 'assistant' && (
                  <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px] shrink-0 mb-0.5">D</div>
                )}
                <div className={`max-w-[82%] px-3 py-2.5 rounded-2xl text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-orange-500 text-white rounded-br-sm'
                    : 'bg-white border border-gray-100 text-gray-800 rounded-bl-sm shadow-sm'
                }`}>
                  {m.text.split('\n').map((line, j) => (
                    <p key={j} className={j > 0 ? 'mt-1' : ''}>{line || '\u00A0'}</p>
                  ))}
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {loading && (
              <div className="flex items-end gap-1.5">
                <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px] shrink-0">D</div>
                <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-3 py-3 flex gap-1 shadow-sm">
                  {[0, 150, 300].map(d => (
                    <div key={d} className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </div>
            )}

            {/* Quick suggestions on first message */}
            {isFirstMessage && !loading && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK.map(q => (
                  <button key={q} onClick={() => send(q)}
                    className="text-[11px] bg-white border border-gray-200 text-gray-600 px-2.5 py-1.5 rounded-full hover:border-orange-300 hover:text-orange-600 transition-colors shadow-sm">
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
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
              placeholder="Ask Dal anything..."
              className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-3 py-2 text-sm focus:outline-none focus:border-orange-300 placeholder-gray-400"
            />
            <button
              onClick={() => send()}
              disabled={!input.trim() || loading}
              className="w-9 h-9 bg-orange-500 disabled:opacity-40 hover:bg-orange-400 rounded-full flex items-center justify-center transition-colors shrink-0"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path d="M22 2L11 13" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                <path d="M22 2L15 22 11 13 2 9l20-7z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
