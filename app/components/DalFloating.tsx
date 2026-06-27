"use client";
import { useState, useRef, useEffect } from 'react';

export default function DalFloating() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<any[]>([
    { role: 'assistant', text: "Hi! I'm Dal 👋\nAsk me anything about your order, our menu, or just say what you're craving!" }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const send = async (text?: string) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    setInput('');
    const newMsgs = [...messages, { role: 'user', text: msg }];
    setMessages(newMsgs);
    setLoading(true);
    try {
      const r = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMsgs.map(m => ({ role: m.role, content: m.text })) }),
      });
      const reader = r.body?.getReader();
      const decoder = new TextDecoder();
      let reply = '';
      setMessages(m => [...m, { role: 'assistant', text: '' }]);
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        reply += decoder.decode(value);
        setMessages(m => [...m.slice(0, -1), { role: 'assistant', text: reply }]);
      }
    } catch {
      setMessages(m => [...m, { role: 'assistant', text: "Something went wrong 😅 Try again!" }]);
    }
    setLoading(false);
  };

  const QUICK = ["What's on the menu?", "Track my order", "How long does delivery take?", "I'm hungry 😋"];

  return (
    <>
      {/* bubble */}
      <button onClick={() => setOpen(o => !o)}
        className="fixed bottom-5 right-5 z-50 w-14 h-14 bg-orange-500 hover:bg-orange-400 rounded-full shadow-2xl flex items-center justify-center transition-all active:scale-95">
        {open
          ? <svg width="20" height="20" fill="none" stroke="white" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
          : <span className="text-white font-black text-lg">D</span>
        }
      </button>

      {/* chat panel */}
      {open && (
        <div className="fixed bottom-24 right-5 z-50 w-80 sm:w-96 bg-white rounded-3xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden" style={{ height: '480px' }}>
          {/* header */}
          <div className="bg-orange-500 px-4 py-3 flex items-center gap-3">
            <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center text-white font-black text-sm">D</div>
            <div>
              <p className="text-white font-black text-sm">Dal AI</p>
              <p className="text-orange-100 text-[10px]">Instadal Assistant · Always online</p>
            </div>
          </div>

          {/* messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-gray-50">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} items-end gap-1.5`}>
                {m.role === 'assistant' && (
                  <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px] shrink-0">D</div>
                )}
                <div className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm ${m.role === 'user' ? 'bg-orange-500 text-white rounded-br-sm' : 'bg-white border border-gray-100 text-gray-800 rounded-bl-sm'}`}>
                  {m.text.split('\n').map((l: string, j: number) => <p key={j}>{l || '\u00A0'}</p>)}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-end gap-1.5">
                <div className="w-6 h-6 bg-orange-500 rounded-full flex items-center justify-center text-white font-black text-[9px]">D</div>
                <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-3 py-2.5 flex gap-1">
                  {[0,150,300].map(d => <div key={d} className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce" style={{animationDelay:`${d}ms`}}/>)}
                </div>
              </div>
            )}
            {messages.length === 1 && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK.map(q => (
                  <button key={q} onClick={() => send(q)}
                    className="text-[11px] bg-white border border-gray-200 text-gray-600 px-2.5 py-1.5 rounded-full hover:border-orange-300 hover:text-orange-600 transition-colors">
                    {q}
                  </button>
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* input */}
          <div className="p-3 bg-white border-t border-gray-100 flex gap-2">
            <input value={input} onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
              placeholder="Ask Dal anything..."
              className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-3 py-2 text-sm focus:outline-none focus:border-orange-300 placeholder-gray-400" />
            <button onClick={() => send()} disabled={!input.trim() || loading}
              className="w-9 h-9 bg-orange-500 disabled:opacity-40 hover:bg-orange-400 rounded-full flex items-center justify-center transition-colors shrink-0">
              <svg width="14" height="14" fill="white" viewBox="0 0 24 24"><path d="M22 2L11 13"/><path d="M22 2L15 22 11 13 2 9l20-7z" stroke="white" fill="none" strokeWidth="2"/></svg>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
