"use client";
import { useState, useEffect, useRef, useCallback } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// DAG — INSTADAL'S MERCHANT AI BUSINESS ASSISTANT
//
// Embedded in the merchant dashboard. Knows this vendor's live data:
// orders, revenue, products, pending items. Helps them understand their
// business and act on issues fast.
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "How are my sales this week?",
  "What's selling best right now?",
  "Do I have any pending orders?",
  "How can I increase my revenue?",
  "What products should I add?",
];

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2">
      <div className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0 text-white font-black text-[10px]">G</div>
      <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
        {[0, 150, 300].map(d => (
          <div key={d} className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: d + 'ms' }} />
        ))}
      </div>
    </div>
  );
}

function ChatMessage({ msg }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center shrink-0 text-white font-black text-[10px]">G</div>
      )}
      <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
        isUser
          ? 'bg-orange-500 text-white rounded-br-sm'
          : 'bg-white border border-gray-100 text-gray-800 rounded-bl-sm'
      }`}>
        {msg.content}
      </div>
    </div>
  );
}

export default function DagWidget({ vendorName }) {
  const [open, setOpen]         = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [greeted, setGreeted]   = useState(false);
  const bottomRef               = useRef(null);
  const inputRef                = useRef(null);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  useEffect(() => {
    if (open && !greeted) {
      setGreeted(true);
      const greeting = vendorName
        ? `Hi! I'm DAG, your business assistant for ${vendorName}. I can see your live orders, revenue, and products. What would you like to know?`
        : `Hi! I'm DAG, your Instadal business assistant. Ask me about your orders, sales, or products.`;
      setMessages([{ role: 'assistant', content: greeting }]);
    }
    if (open) setTimeout(() => inputRef.current?.focus(), 100);
  }, [open, greeted, vendorName]);

  const send = async (text) => {
    const userText = (text || input).trim();
    if (!userText || loading) return;
    setInput('');

    const newMessages = [...messages, { role: 'user', content: userText }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await fetch('/api/dag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      const reply = res.ok && data.reply
        ? data.reply
        : (data.error || 'Something went wrong. Try again!');

      // Word-by-word reveal
      const words = reply.split(' ');
      let revealed = '';
      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);
      for (let i = 0; i < words.length; i++) {
        revealed += (i === 0 ? '' : ' ') + words[i];
        const snap = revealed;
        setMessages(prev => {
          const u = [...prev];
          u[u.length - 1] = { role: 'assistant', content: snap };
          return u;
        });
        await new Promise(r => setTimeout(r, 14));
      }
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Network error. Check your connection and try again.' }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-[200] w-14 h-14 rounded-full bg-orange-500 shadow-lg flex items-center justify-center hover:bg-orange-400 transition-colors"
        title="DAG — Business AI"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          <circle cx="9" cy="10" r="1" fill="white" stroke="none"/>
          <circle cx="12" cy="10" r="1" fill="white" stroke="none"/>
          <circle cx="15" cy="10" r="1" fill="white" stroke="none"/>
        </svg>
        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-green-400 border-2 border-white text-[8px] font-black text-gray-900 flex items-center justify-center">AI</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-[200] w-[340px] sm:w-[380px] flex flex-col rounded-2xl overflow-hidden shadow-2xl border border-gray-200 bg-white" style={{ height: 'min(540px, 80vh)' }}>
      {/* Header */}
      <div className="bg-gray-900 px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="w-8 h-8 rounded-full bg-orange-500 flex items-center justify-center text-white font-black text-sm">G</div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-black text-sm leading-none">DAG</p>
          <p className="text-gray-400 text-[10px] mt-0.5">Your business AI — live data</p>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="w-7 h-7 rounded-full bg-gray-800 flex items-center justify-center text-gray-400 hover:text-white"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
        {messages.map((msg, i) => <ChatMessage key={i} msg={msg} />)}
        {loading && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions (only if just started) */}
      {messages.length <= 1 && !loading && (
        <div className="px-3 pt-2 pb-1 flex gap-1.5 overflow-x-auto shrink-0 scrollbar-hide bg-gray-50">
          {SUGGESTIONS.map((s, i) => (
            <button
              key={i}
              onClick={() => send(s)}
              className="shrink-0 bg-white border border-gray-200 text-gray-600 text-[10px] font-bold px-3 py-1.5 rounded-full hover:border-orange-300 hover:text-orange-600 transition-colors whitespace-nowrap"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="p-3 border-t border-gray-100 bg-white shrink-0 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask about your business…"
          className="flex-1 bg-gray-100 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-orange-300"
          disabled={loading}
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || loading}
          className="w-10 h-10 rounded-xl bg-orange-500 disabled:bg-gray-200 flex items-center justify-center transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13"/>
            <polygon points="22 2 15 22 11 13 2 9 22 2"/>
          </svg>
        </button>
      </div>
    </div>
  );
}
