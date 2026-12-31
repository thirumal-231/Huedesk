import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import ChatSidebar from '../components/ChatSidebar';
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
  const { request, sendMessage } = useApi();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true); // first load of the sidebar list
  const [chatLoading, setChatLoading] = useState(Boolean(conversationId)); // opening an existing chat
  const skipLoadFor = useRef<string | null>(null); // conversation we just created and are already streaming into

  const loadConversations = useCallback(
    () => request<Conversation[]>('/conversations').then(setConversations).catch(() => {}).finally(() => setListLoading(false)),
    [request],
  );
  useEffect(() => { loadConversations(); }, [loadConversations]);

  useEffect(() => {
    setError(null);
    setChatLoading(false);
    if (!conversationId) { setConversation(null); setMessages([]); return; }
    if (skipLoadFor.current === conversationId) return;
    let stale = false; // set when another chat is opened first, so a slow reply can't overwrite it
    setChatLoading(true);
    request<{ conversation: Conversation; messages: Message[] }>(`/conversations/${conversationId}/messages`)
      .then((r) => { if (!stale) { setConversation(r.conversation); setMessages(r.messages); } })
      .catch((e) => { if (!stale) setError(e.message); })
      .finally(() => { if (!stale) setChatLoading(false); });
    return () => { stale = true; };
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

  const rename = async ({ id }: Conversation, title: string) => {
    // update the UI right away, then tell the server; reload the list if that fails
    setConversations((cs) => cs.map((c) => (c.id === id ? { ...c, title } : c)));
    if (conversation?.id === id) setConversation({ ...conversation, title });
    try {
      await request(`/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename the chat');
      loadConversations();
    }
  };

  const remove = async (c: Conversation) => {
    try {
      await request(`/conversations/${c.id}`, { method: 'DELETE' });
      setConversations((cs) => cs.filter((x) => x.id !== c.id));
      if (c.id === conversationId) navigate('/'); // we were looking at it
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the chat');
    }
  };

  // The server names a new chat after its first message, so the sidebar list has the freshest title
  const title = conversations.find((c) => c.id === conversation?.id)?.title ?? conversation?.title ?? 'New chat';

  return (
    <SidebarProvider className="h-svh">
      <ChatSidebar
        conversations={conversations}
        loading={listLoading}
        activeId={conversationId}
        onRename={rename}
        onDelete={remove}
      />

      {/* min-w-0 / min-h-0 let this column shrink, so only the messages scroll */}
      <SidebarInset className="min-h-0 min-w-0">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
          <SidebarTrigger />
          <span className="truncate text-sm font-medium">{title}</span>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 py-6">
            {chatLoading ? (
              <ChatSkeleton />
            ) : messages.length === 0 && streaming === null ? (
              <div className="m-auto max-w-xl py-6 text-center">
                <h1 className="text-2xl font-semibold tracking-tight text-balance">How can we help with Color Ideas VR?</h1>
                <p className="mt-2 text-sm text-muted-foreground">Ask in English or Hindi. Pick a common problem or type your own.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {STARTERS.map((s) => (
                    <Button key={s} variant="outline" onClick={() => send(s)}>{s}</Button>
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
            {error && (
              <Alert variant="destructive" className="mt-4">
                <CircleAlertIcon />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl">
          <Composer disabled={streaming !== null || chatLoading} onSend={send} />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** Grey placeholder shaped like a question and an answer. */
function ChatSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading chat">
      <Skeleton className="h-10 w-1/2 self-end" />
      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}
