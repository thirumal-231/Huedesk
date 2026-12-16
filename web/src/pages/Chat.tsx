import { useCallback, useEffect, useRef, useState } from 'react';
import { UserButton } from '@clerk/react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMe } from '../App';
import Composer from '../components/Composer';
import MessageList from '../components/MessageList';
import { useApi, type Conversation, type Message } from '../lib/api';

const STARTERS = [
  'Link cable is not detected',
  'How do I create a Meta account?',
  'USB connection issue with the headset',
  'Headset शुरू नहीं हो रहा',
];

export default function Chat() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const me = useMe();
  const { request, sendMessage } = useApi();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const skipLoadFor = useRef<string | null>(null); // conversation we just created and are already streaming into

  const loadConversations = useCallback(
    () => request<Conversation[]>('/conversations').then(setConversations).catch(() => {}),
    [request],
  );
  useEffect(() => { loadConversations(); }, [loadConversations]);

  useEffect(() => {
    setError(null);
    setSidebarOpen(false);
    if (!conversationId) { setConversation(null); setMessages([]); return; }
    if (skipLoadFor.current === conversationId) return;
    request<{ conversation: Conversation; messages: Message[] }>(`/conversations/${conversationId}/messages`)
      .then((r) => { setConversation(r.conversation); setMessages(r.messages); })
      .catch((e) => setError(e.message));
  }, [conversationId, request]);

  const send = async (text: string) => {
    setError(null);
    let conv = conversation;
    if (!conv) {
      conv = await request<Conversation>('/conversations', { method: 'POST' });
      skipLoadFor.current = conv.id;
      setConversation(conv);
      navigate(`/c/${conv.id}`);
    }
    const pendingId = `pending-${Date.now()}`;
    setMessages((m) => [...m, { id: pendingId, conversationId: conv.id, role: 'user', content: text, sources: [], lowConfidence: false, feedback: null, createdAt: new Date().toISOString() }]);
    setStreaming('');
    try {
      await sendMessage(conv.id, text, {
        user: (msg) => setMessages((m) => m.map((x) => (x.id === pendingId ? msg : x))),
        token: (t) => setStreaming((s) => (s ?? '') + t),
        done: (msg) => { setStreaming(null); setMessages((m) => [...m, msg]); },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setStreaming(null);
      skipLoadFor.current = null;
      loadConversations();
    }
  };

  const feedback = async (id: string, value: 'up' | 'down' | null) => {
    setMessages((m) => m.map((x) => (x.id === id ? { ...x, feedback: value } : x)));
    await request(`/messages/${id}/feedback`, { method: 'POST', body: JSON.stringify({ value }) }).catch(() => {});
  };

  const escalate = async () => {
    if (!conversation) return;
    const r = await request<{ message: Message }>(`/conversations/${conversation.id}/escalate`, { method: 'POST' });
    setConversation({ ...conversation, status: 'escalated' });
    setMessages((m) => [...m, r.message]);
    loadConversations();
  };

  return (
    <div className="flex h-full">
      {/* sidebar: drawer on phones, fixed column on desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-20 w-72 transform border-r bg-white transition-transform md:static md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center justify-between border-b p-3">
          <span className="font-semibold text-indigo-600">HueDesk</span>
          <Link to="/" className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white">+ New chat</Link>
        </div>
        <nav className="h-[calc(100%-7rem)] overflow-y-auto p-2">
          {conversations.map((c) => (
            <Link
              key={c.id}
              to={`/c/${c.id}`}
              className={`mb-1 block truncate rounded-lg px-3 py-2 text-sm ${c.id === conversationId ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`}
            >
              {c.status === 'escalated' && <span title="With support team">🧑‍💼 </span>}
              {c.title}
            </Link>
          ))}
          {conversations.length === 0 && <p className="p-3 text-sm text-slate-400">No conversations yet.</p>}
        </nav>
        <div className="flex items-center gap-2 border-t p-3">
          <UserButton />
          <span className="truncate text-sm text-slate-600">{me?.name ?? me?.email}</span>
          {me?.role === 'admin' && <Link to="/admin" className="ml-auto text-sm text-indigo-600">Admin</Link>}
        </div>
      </aside>
      {sidebarOpen && <div className="fixed inset-0 z-10 bg-black/30 md:hidden" onClick={() => setSidebarOpen(false)} />}

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b bg-white px-3 py-2 md:hidden">
          <button onClick={() => setSidebarOpen(true)} aria-label="Open conversations" className="rounded p-2 hover:bg-slate-100">☰</button>
          <span className="truncate font-medium">{conversation?.title ?? 'New chat'}</span>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="mx-auto max-w-3xl">
            {messages.length === 0 && streaming === null ? (
              <div className="mt-10 text-center">
                <h1 className="text-2xl font-semibold">How can we help with Color Ideas VR?</h1>
                <p className="mt-2 text-slate-500">Ask in English or Hindi. Pick a common problem or type your own.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {STARTERS.map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-full border bg-white px-4 py-2 text-sm hover:border-indigo-400">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <MessageList
                messages={messages}
                streaming={streaming}
                onFeedback={feedback}
                onEscalate={escalate}
                escalated={conversation?.status === 'escalated'}
              />
            )}
            {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl">
          <Composer disabled={streaming !== null} onSend={send} />
        </div>
      </section>
    </div>
  );
}
