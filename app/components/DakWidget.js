"use client";
import { useState, useEffect, useRef, useCallback } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// DAK — INSTADAL'S ADMIN AI COMMAND CENTER ASSISTANT
//
// Embedded in the admin dashboard. Sees platform-wide data: GMV, orders,
// vendors, stale orders, zone performance. Helps admins identify issues
// and understand the platform at a glance.
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "What needs my attention right now?",
  "How is the platform doing today?",
  "Any stale orders I should chase?",
  "Which city is performing best?",
  "How are vendor statuses looking?",
];

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2">
      <div className="w-7 h-7 rounded-full bg-gray-700 flex items-center justify-center shrink-0 text-orange-400 font-black text-[10px]">K</div>
      <div className="bg-gray-800 border border-gray-700 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
        {[0, 150, 300].map(d => (
          <div key={d} className="w-1.5 h-1.5 bg-orange-500 rounded-full animate-bounce" style={{ animationDelay: d + 'ms' }} />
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
        <div className="w-7 h-7 rounded-full bg-gray-700 flex items-center justify-center shrink-0 text-orange-400 font-black text-[10px]">K</div>
      )}
      <div className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
        isUser
          ? 'bg-orange-500 text-white rounded-br-sm'
          : 'bg-gray-800 border border-gray-700 text-gray-200 rounded-bl-sm'
      }`}>
        {msg.content}
      </div>
    </div>
  );
}

export default function DakWidget({ adminName, isSuperAdmin }) {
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
      const greeting = isSuperAdmin
        ? `Command center online. I'm DAK — I have full visibility across all zones. What do you need?`
        : `Hi ${adminName || 'there'}. I'm DAK, your zone command assistant. I can see your live orders, revenue, and vendor status. What's on your mind?`;
      setMessages([{ role: 'assistant', content: greeting }]);
    }
    if (open) setTimeout(() => inputRef.current?.focus(), 100);
  }, [open, greeted, adminName, isSuperAdmin]);

  const send = async (text) => {
    const userText = (text || input).trim();
    if (!userText || loading) return;
    setInput('');

    const newMessages = [...messages, { role: 'user', content: userText }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await fetch('/api/dak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      const reply = res.ok && data.reply
        ? data.reply
        : (data.error || 'Something went wrong. Try again.');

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
      setMessages(prev => [...prev, { role: 'assistant', content: 'Network error. Check your connection.' }]);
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
        className="fixed bottom-6 right-6 z-[200] w-14 h-14 rounded-full bg-gray-900 border border-gray-700 shadow-lg flex items-center justify-center hover:bg-gray-800 transition-colors"
        title="DAK — Admin AI"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#f97316" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="3" width="20" height="14" rx="2"/>
          <path d="M8 21h8M12 17v4"/>
        </svg>
        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-orange-500 border-2 border-gray-900 text-[8px] font-black text-white flex items-center justify-center">AI</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-[200] w-[340px] sm:w-[380px] flex flex-col rounded-2xl overflow-hidden shadow-2xl border border-gray-700 bg-gray-900" style={{ height: 'min(560px, 82vh)' }}>
      {/* Header */}
      <div className="bg-gray-950 border-b border-gray-800 px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="w-8 h-8 rounded-full bg-gray-800 border border-orange-500/40 flex items-center justify-center text-orange-400 font-black text-sm">K</div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-black text-sm leading-none">DAK</p>
          <p className="text-gray-500 text-[10px] mt-0.5">
            {isSuperAdmin ? 'Platform-wide command AI' : 'Zone command AI — live data'}
          </p>
        </div>
        {/* Status dot */}
        <div className="flex items-center gap-1.5 mr-1">
          <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
          <span className="text-gray-500 text-[9px] font-bold">LIVE</span>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="w-7 h-7 rounded-full bg-gray-800 flex items-center justify-center text-gray-500 hover:text-white"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-900">
        {messages.map((msg, i) => <ChatMessage key={i} msg={msg} />)}
        {loading && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions */}
      {messages.length <= 1 && !loading && (
        <div className="px-3 pt-2 pb-1 flex gap-1.5 overflow-x-auto shrink-0 bg-gray-900">
          {SUGGESTIONS.map((s, i) => (
            <button
              key={i}
              onClick={() => send(s)}
              className="shrink-0 bg-gray-800 border border-gray-700 text-gray-400 text-[10px] font-bold px-3 py-1.5 rounded-full hover:border-orange-500/50 hover:text-orange-400 transition-colors whitespace-nowrap"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="p-3 border-t border-gray-800 bg-gray-950 shrink-0 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask about the platform…"
          className="flex-1 bg-gray-800 border border-gray-700 text-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-orange-500/40 placeholder-gray-600"
          disabled={loading}
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || loading}
          className="w-10 h-10 rounded-xl bg-orange-500 disabled:bg-gray-700 flex items-center justify-center transition-colors"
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
