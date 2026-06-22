"use client";
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../CartContext';
import { track } from '../../lib/trackEvent';

// ─────────────────────────────────────────────────────────────────────────────
// DAL — INSTADAL'S AI ORDERING ASSISTANT
//
// WHAT'S NEW IN THIS VERSION:
//   1. Persistent chat history — every conversation is saved to localStorage
//      under a list of "sessions". Closing the widget or refreshing the page
//      no longer loses the conversation.
//   2. Multiple chats — a history panel lets the user start a new chat while
//      keeping old ones, and switch back to any previous conversation.
//   3. GPS-aware greeting — Dal's first message acknowledges how the city
//      was determined (auto-detected vs manually picked) instead of staying
//      silent about it.
//   4. One-tap checkout — when Dal is confident about what the user wants,
//      it calls a tool that builds a real cart (validated server-side against
//      the actual vendor/product list) and the UI shows a "Review & Checkout"
//      button. Tapping it adds the items to the real cart (via CartContext,
//      the same one the rest of the app uses) and routes to /checkout —
//      so the EXISTING Paystack + webhook + merchant/admin notification flow
//      handles everything downstream. Dal doesn't need its own payment or
//      notification logic at all.
//
// STORAGE SHAPE (localStorage key: 'instadal_dal_sessions'):
//   [{ id, title, messages: [{role, content}], updatedAt }]
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "What's good for lunch right now?",
  "I have ₦1,500 — what can I get?",
  "I want something spicy 🌶️",
  "What's the fastest option?",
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
  } catch {
    return [];
  }
}

function saveSessions(sessions) {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
  } catch {}
}

function makeSessionId() {
  return 'dal_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function titleFromMessages(messages) {
  const firstUser = messages.find(m => m.role === 'user');
  if (!firstUser) return 'New chat';
  const text = firstUser.content.trim();
  return text.length > 32 ? text.slice(0, 32) + '…' : text;
}

function relativeTime(ts) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return min + 'm ago';
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + 'h ago';
  const day = Math.floor(hr / 24);
  return day + 'd ago';
}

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

export default function DalWidget({ vendors = [], city = '', locationSource = 'unknown', closedCount = 0 }) {
  const router = useRouter();
  const { addToCart } = useCart();

  const [open,       setOpen]       = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [sessions,    setSessions]    = useState([]);
  const [activeId,    setActiveId]    = useState(null);
  const [messages,    setMessages]    = useState([]);
  const [pendingOrder, setPendingOrder] = useState(null); // { items } from last tool call

  const [input,    setInput]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [pulse,    setPulse]    = useState(false);

  const bottomRef = useRef(null);
  const inputRef  = useRef(null);

  // ── Load sessions from localStorage on mount ─────────────────────────────────
  useEffect(() => {
    const loaded = loadSessions();
    setSessions(loaded);
  }, []);

  // Pulse the trigger button after 8 seconds to draw attention
  useEffect(() => {
    const t = setTimeout(() => setPulse(true), 8000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (open) setPulse(false);
  }, [open]);

  // ── Open widget: resume most recent session, or start a fresh greeting ──────
  useEffect(() => {
    if (!open) return;
    if (activeId) return; // already have an active session

    const loaded = loadSessions();
    setSessions(loaded);

    if (loaded.length > 0) {
      // Resume the most recently updated session
      const mostRecent = loaded[0];
      setActiveId(mostRecent.id);
      setMessages(mostRecent.messages);
    } else {
      startNewChat();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Persist messages to the active session whenever they change ─────────────
  useEffect(() => {
    if (!activeId || messages.length === 0) return;
    setSessions(prev => {
      const updated = prev.map(s =>
        s.id === activeId
          ? { ...s, messages, title: titleFromMessages(messages), updatedAt: Date.now() }
          : s
      );
      // Re-sort by most recently updated
      updated.sort((a, b) => b.updatedAt - a.updatedAt);
      saveSessions(updated);
      return updated;
    });
  }, [messages, activeId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading]);

  // Focus input when opened (and history panel is closed)
  useEffect(() => {
    if (open && !showHistory && inputRef.current) {
      setTimeout(() => inputRef.current && inputRef.current.focus(), 300);
    }
  }, [open, showHistory]);

  // ── Build the GPS-aware greeting ─────────────────────────────────────────────
  function buildGreeting() {
    const noVendorsOpen = vendors.length === 0;
    const allClosedRightNow = noVendorsOpen && closedCount > 0;

    if (allClosedRightNow) {
      // There ARE vendors registered here, they're just outside their hours
      // right now. Be specific about this rather than vaguely saying
      // "nothing available" — it's a temporary, time-based thing, not a
      // permanent gap in coverage.
      return `Hey! I'm Dal 👋 — quick heads up: ${city ? 'the vendors in ' + city : 'the vendors here'} are closed right now (outside their operating hours), but they'll be back. Want me to remember what you're craving so I can suggest it the moment they open?`;
    }
    if (noVendorsOpen) {
      // Genuinely no vendors registered in this city/zone at all
      return `Hey! I'm Dal 👋 — I don't see any vendors set up in ${city || 'this area'} just yet. We're growing fast though! Try switching your delivery zone, or check back soon.`;
    }
    if (locationSource === 'gps' && city) {
      return `Hey! I'm Dal 👋 — I noticed you're in ${city} (got that from your location). I know every vendor delivering there right now. What are you in the mood for?`;
    }
    if (locationSource === 'manual' && city) {
      return `Hey! I'm Dal 👋 — your personal food guide for ${city}. I know every active vendor and menu right now. What are you feeling like today?`;
    }
    return `Hey! I'm Dal 👋 — your personal food guide on Instadal. Tell me what you're craving and I'll find the perfect option for you right now.`;
  }

  // ── Session management ────────────────────────────────────────────────────────
  function startNewChat() {
    const id = makeSessionId();
    const greeting = { role: 'assistant', content: buildGreeting() };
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

  function switchToSession(session) {
    setActiveId(session.id);
    setMessages(session.messages);
    setPendingOrder(null);
    setShowHistory(false);
  }

  function deleteSession(id, e) {
    e.stopPropagation();
    setSessions(prev => {
      const updated = prev.filter(s => s.id !== id);
      saveSessions(updated);
      return updated;
    });
    if (id === activeId) {
      // If we deleted the active session, start fresh
      setActiveId(null);
      setMessages([]);
      setTimeout(() => startNewChat(), 0);
    }
  }

  // ── Send message ─────────────────────────────────────────────────────────────
  const sendMessage = async (text) => {
    const userText = (text || input).trim();
    if (!userText || loading) return;

    setInput('');
    setPendingOrder(null);
    const newMessages = [...messages, { role: 'user', content: userText }];
    setMessages(newMessages);
    setLoading(true);

    track('dal_message', { searchQuery: userText, city, meta: { sessionId: activeId } });

    try {
      const response = await fetch('/api/dal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          vendors,
          city,
          locationSource,
          closedCount,
          sessionId: activeId,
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
        await new Promise(r => setTimeout(r, 16));
      }

      // If Dal built an order, surface the checkout action
      if (response.ok && data.order && data.order.items && data.order.items.length > 0) {
        setPendingOrder(data.order);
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

  // ── One-tap checkout: add Dal's built order to the REAL cart, then route ────
  const handleReviewCheckout = () => {
    if (!pendingOrder) return;
    pendingOrder.items.forEach(item => addToCart(item));
    setPendingOrder(null);
    setOpen(false);
    router.push('/checkout');
  };

  const orderTotal = pendingOrder
    ? pendingOrder.items.reduce((sum, i) => sum + (i.price || 0), 0)
    : 0;

  return (
    <>
      {/* ── CHAT PANEL ────────────────────────────────────────────────────────── */}
      {open && (
        <div className="fixed inset-0 z-[160] flex items-end justify-end pointer-events-none">
          <div
            className="absolute inset-0 bg-gray-950/40 backdrop-blur-[2px] pointer-events-auto"
            onClick={() => setOpen(false)}
          />

          <div
            className="relative pointer-events-auto w-full max-w-[420px] mx-auto sm:mx-4 sm:mb-6 rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
            style={{
              height: 'min(640px, 90vh)',
              background: '#fafafa',
              boxShadow: '0 -4px 40px rgba(0,0,0,0.15)',
            }}
          >
            {/* Header */}
            <div className="bg-black px-4 py-3 flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-full bg-orange-500 flex items-center justify-center shrink-0 relative">
                <span className="text-white font-black text-sm">D</span>
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 border-2 border-black" />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-white font-black text-sm leading-none">Dal</p>
                <p className="text-gray-400 text-[10px] mt-0.5">
                  Instadal AI · knows every menu in {city || 'your city'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {/* History toggle */}
                <button
                  onClick={() => setShowHistory(h => !h)}
                  className={
                    'w-8 h-8 rounded-full flex items-center justify-center transition-colors ' +
                    (showHistory ? 'bg-orange-500 text-white' : 'bg-white/10 text-gray-400 hover:text-white')
                  }
                  title="Chat history"
                >
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9"/>
                    <polyline points="12 7 12 12 15 14"/>
                  </svg>
                </button>

                {/* New chat */}
                <button
                  onClick={startNewChat}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                  title="New chat"
                >
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5"
                    strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <line x1="12" y1="5" x2="12" y2="19"/>
                    <line x1="5" y1="12" x2="19" y2="12"/>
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

            <div className="h-0.5 bg-gradient-to-r from-orange-500 to-amber-400 shrink-0" />

            {/* ── HISTORY PANEL ──────────────────────────────────────────────────── */}
            {showHistory ? (
              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider px-1 pb-1">
                  Your conversations
                </p>
                {sessions.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-8">No past chats yet.</p>
                ) : (
                  sessions.map(s => (
                    <div
                      key={s.id}
                      onClick={() => switchToSession(s)}
                      className={
                        'group flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ' +
                        (s.id === activeId ? 'bg-orange-50 border border-orange-200' : 'bg-white border border-gray-100 hover:border-gray-200')
                      }
                    >
                      <div className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-[10px] font-black shrink-0">
                        D
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-gray-900 truncate">{s.title}</p>
                        <p className="text-[10px] text-gray-400">{relativeTime(s.updatedAt)}</p>
                      </div>
                      <button
                        onClick={(e) => deleteSession(s.id, e)}
                        className="text-gray-300 hover:text-red-400 transition-colors font-black text-sm shrink-0 opacity-0 group-hover:opacity-100"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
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

                  {/* ── Review & Checkout card — appears when Dal built an order ──── */}
                  {pendingOrder && !loading && (
                    <div className="flex items-end gap-2 justify-start">
                      <div className="w-7 h-7 shrink-0" />
                      <div className="bg-white border-2 border-orange-200 rounded-2xl p-4 max-w-[85%] shadow-sm">
                        <p className="text-[10px] font-black text-orange-600 uppercase tracking-wider mb-2">
                          Ready to order
                        </p>
                        <div className="space-y-1.5 mb-3">
                          {pendingOrder.items.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs">
                              <span className="text-gray-700 font-medium truncate pr-2">{item.name}</span>
                              <span className="text-gray-900 font-black shrink-0">
                                ₦{(item.price || 0).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between text-xs font-black text-gray-900 border-t border-dashed border-gray-200 pt-2 mb-3">
                          <span>Total</span>
                          <span className="text-orange-600">₦{orderTotal.toLocaleString()}</span>
                        </div>
                        <button
                          onClick={handleReviewCheckout}
                          className="w-full bg-orange-500 hover:bg-orange-400 text-white font-black text-xs py-2.5 rounded-xl transition-colors"
                        >
                          Review & Checkout →
                        </button>
                      </div>
                    </div>
                  )}

                  <div ref={bottomRef} />
                </div>

                {/* Suggestion chips — only on a fresh single-message chat */}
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
              </>
            )}
          </div>
        </div>
      )}

      {/* ── FLOATING TRIGGER BUTTON ───────────────────────────────────────────── */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-4 z-[150] flex items-center gap-2.5 transition-all"
          style={{ filter: 'drop-shadow(0 4px 20px rgba(234,88,12,0.4))' }}
        >
          {pulse && (
            <span className="absolute inset-0 rounded-full animate-ping bg-orange-500 opacity-30" />
          )}

          <div className={
            'relative flex items-center gap-2.5 bg-orange-500 text-white rounded-full transition-all ' +
            (pulse ? 'px-4 py-3' : 'w-14 h-14 justify-center')
          }>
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
