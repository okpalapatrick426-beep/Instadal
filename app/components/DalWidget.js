"use client";
import { useState, useEffect, useRef } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// DAL — INSTADAL'S AI FOOD ASSISTANT
//
// Dal is a floating chat widget powered by the Claude API.
// It knows about Instadal, knows the active vendors and their menus,
// and helps customers decide what to eat, find dishes, and place orders.
//
// ARCHITECTURE:
//   - Floats bottom-right on the homepage (above the fold, below the cart)
//   - Opens into a full chat panel (mobile-first, max 420px)
//   - Passes vendor/menu context to Claude on every message so Dal can make
//     real recommendations from what's actually available right now
//   - Uses streaming-style word-by-word reveal for a responsive feel
//   - Turbopack-safe: no optional chaining in JSX expressions
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "What's good for lunch right now?",
  "I have ₦1,500 — what can I get?",
  "I want something spicy 🌶️",
  "What's the fastest option?",
  "Surprise me!",
];

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2 justify-start">
      <div className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0 text-white font-black text-[10px]">
        D
      </div>
      <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
        {[0, 150, 300].map(d => (
          <div
            key={d}
            className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"
            style={{ animationDelay: d + 'ms' }}
          />
        ))}
      </div>
    </div>
  );
}

export default function DalWidget({ vendors = [], city = '' }) {
  const [open,     setOpen]     = useState(false);
  const [messages, setMessages] = useState([]);
  const [input,    setInput]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [pulse,    setPulse]    = useState(false);

  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  // Pulse the button after 8 seconds to draw attention
  useEffect(() => {
    const t = setTimeout(() => setPulse(true), 8000);
    return () => clearTimeout(t);
  }, []);

  // Stop pulsing once opened
  useEffect(() => {
    if (open) setPulse(false);
  }, [open]);

  // Greet user on first open
  useEffect(() => {
    if (open && !hasOpened) {
      setHasOpened(true);
      const greeting = city
        ? `Hey! I'm Dal 👋 — your personal food guide on Instadal. I know every vendor delivering in ${city} right now. What are you feeling like today?`
        : `Hey! I'm Dal 👋 — your personal food guide on Instadal. Tell me what you're craving and I'll find the perfect option for you right now.`;
      setMessages([{ role: 'assistant', content: greeting }]);
    }
  }, [open, hasOpened, city]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading]);

  // Focus input when opened
  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current && inputRef.current.focus(), 300);
    }
  }, [open]);

  const sendMessage = async (text) => {
    const userText = (text || input).trim();
    if (!userText || loading) return;

    setInput('');
    const newMessages = [...messages, { role: 'user', content: userText }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const response = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          vendors,
          city,
        }),
      });

      const data = await response.json();

      const reply =
        response.ok && data.reply
          ? data.reply
          : (data.error || 'Sorry, I had a little hiccup. Try asking again!');

      // Word-by-word reveal for a typing feel
      const words = reply.split(' ');
      let revealed = '';
      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

      for (let i = 0; i < words.length; i++) {
        revealed += (i === 0 ? '' : ' ') + words[i];
        const snapshot = revealed;
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: 'assistant', content: snapshot };
          return updated;
        });
        await new Promise(r => setTimeout(r, 18));
      }
    } catch {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: "Hmm, I can't connect right now. Check your internet and try again!" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    setMessages([]);
    setHasOpened(false);
    setOpen(false);
    setTimeout(() => setOpen(true), 50);
  };

  return (
    <>
      {/* ── CHAT PANEL ────────────────────────────────────────────────────────── */}
      {open && (
        <div className="fixed inset-0 z-[160] flex items-end justify-end pointer-events-none">
          {/* Backdrop — tap to close */}
          <div
            className="absolute inset-0 bg-gray-950/40 backdrop-blur-[2px] pointer-events-auto"
            onClick={() => setOpen(false)}
          />

          {/* Panel */}
          <div
            className="relative pointer-events-auto w-full max-w-[420px] mx-auto sm:mx-4 sm:mb-6 rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
            style={{
              height: 'min(600px, 90vh)',
              background: '#fafafa',
              boxShadow: '0 -4px 40px rgba(0,0,0,0.15)',
            }}
          >
            {/* Header */}
            <div className="bg-black px-4 py-3 flex items-center gap-3 shrink-0">
              {/* Dal avatar */}
              <div className="w-9 h-9 rounded-full bg-orange-500 flex items-center justify-center shrink-0 relative">
                <span className="text-white font-black text-sm">D</span>
                {/* Online dot */}
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 border-2 border-black" />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-white font-black text-sm leading-none">Dal</p>
                <p className="text-gray-400 text-[10px] mt-0.5">
                  Instadal AI · knows every menu in {city || 'your city'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {/* Clear chat */}
                <button
                  onClick={clearChat}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                  title="Start over"
                >
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <polyline points="1 4 1 10 7 10"/>
                    <path d="M3.51 15a9 9 0 1 0 .49-3.51"/>
                  </svg>
                </button>

                {/* Close */}
                <button
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors text-lg font-black"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Orange rule */}
            <div className="h-0.5 bg-gradient-to-r from-orange-500 to-amber-400 shrink-0" />

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={'flex items-end gap-2 ' + (msg.role === 'user' ? 'justify-end' : 'justify-start')}
                >
                  {msg.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0 text-white font-black text-[10px]">
                      D
                    </div>
                  )}
                  <div
                    className={
                      'max-w-[80%] px-4 py-3 text-xs leading-relaxed ' +
                      (msg.role === 'user'
                        ? 'bg-orange-500 text-white rounded-2xl rounded-br-sm font-medium'
                        : 'bg-white border border-gray-100 text-gray-800 rounded-2xl rounded-bl-sm shadow-sm')
                    }
                    style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {loading && <TypingIndicator />}
              <div ref={bottomRef} />
            </div>

            {/* Suggestion chips — only on first message */}
            {messages.length <= 1 && !loading && (
              <div className="px-4 pb-2 flex gap-2 overflow-x-auto scrollbar-none shrink-0">
                {SUGGESTIONS.map(s => (
                  <button
                    key={s}
                    onClick={() => sendMessage(s)}
                    className="text-[10px] font-black text-orange-600 bg-orange-50 border border-orange-100 px-3 py-1.5 rounded-full whitespace-nowrap hover:bg-orange-100 transition-colors shrink-0"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* Input */}
            <div className="px-4 py-3 border-t border-gray-100 bg-white flex items-end gap-2 shrink-0">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask Dal anything about food..."
                rows={1}
                className="flex-1 bg-gray-50 border border-gray-100 rounded-2xl px-4 py-2.5 text-xs text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-300 resize-none leading-relaxed"
                style={{ maxHeight: '80px', overflowY: 'auto' }}
              />
              <button
                onClick={() => sendMessage()}
                disabled={!input.trim() || loading}
                className="w-9 h-9 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
              >
                <svg width="16" height="16" fill="none" stroke="white" strokeWidth="2.5"
                  strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <line x1="22" y1="2" x2="11" y2="13"/>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── FLOATING TRIGGER BUTTON ───────────────────────────────────────────── */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-4 z-[150] flex items-center gap-2.5 transition-all"
          style={{
            filter: 'drop-shadow(0 4px 20px rgba(234,88,12,0.4))',
          }}
        >
          {/* Pulse ring */}
          {pulse && (
            <span className="absolute inset-0 rounded-full animate-ping bg-orange-500 opacity-30" />
          )}

          <div className={
            'relative flex items-center gap-2.5 bg-orange-500 text-white rounded-full transition-all ' +
            (pulse ? 'px-4 py-3' : 'w-14 h-14 justify-center')
          }>
            {/* Dal icon */}
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <span className="font-black text-sm">D</span>
            </div>

            {pulse && (
              <div className="text-left">
                <p className="font-black text-xs leading-none">Ask Dal</p>
                <p className="text-orange-200 text-[9px] mt-0.5 leading-none">What should I eat?</p>
              </div>
            )}
          </div>
        </button>
      )}
    </>
  );
}
