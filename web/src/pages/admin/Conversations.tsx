import { useEffect, useState } from 'react';
import { CheckIcon, CircleCheckIcon, MessageSquareTextIcon, ThumbsDownIcon, ThumbsUpIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import MessageList from '../../components/MessageList';
import { useApi, type Message } from '../../lib/api';

type Row = {
  id: string; title: string; status: string; updated_at: string; deleted_at: string | null;
  user_name: string | null; user_email: string | null; user_phone: string | null;
  message_count: number; thumbs_up: number; thumbs_down: number; low_confidence: number;
};
type Unanswered = { id: string; query: string; top_score: number | null; created_at: string; conversation_id: string };

export default function Conversations() {
  const { request } = useApi();
  const [rows, setRows] = useState<Row[]>([]);
  const [unanswered, setUnanswered] = useState<Unanswered[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [rowsLoading, setRowsLoading] = useState(true);
  const [unansweredLoading, setUnansweredLoading] = useState(true);

  useEffect(() => {
    request<Row[]>('/admin/conversations').then(setRows).catch(() => {}).finally(() => setRowsLoading(false));
    request<Unanswered[]>('/admin/unanswered').then(setUnanswered).catch(() => {}).finally(() => setUnansweredLoading(false));
  }, [request]);

  useEffect(() => {
    if (selected) request<Message[]>(`/admin/conversations/${selected}/messages`).then(setMessages).catch(() => {});
  }, [selected, request]);

  const resolve = async (id: string) => {
    await request(`/admin/unanswered/${id}/resolve`, { method: 'POST' });
    setUnanswered((u) => u.filter((x) => x.id !== id));
  };

  // the unanswered question may belong to a chat outside the list, so this can be undefined
  const selectedRow = rows.find((r) => r.id === selected);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.2fr]">
      {/* min-w-0 lets long titles shorten with "…" instead of stretching the column */}
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">Unanswered questions <Badge variant="secondary">{unanswered.length}</Badge></CardTitle>
            <CardDescription>The bot found nothing reliable for these. Add or improve a document, then mark them done.</CardDescription>
          </CardHeader>
          <CardContent className="max-h-72 overflow-y-auto px-3">
            {unansweredLoading ? (
              <ListSkeleton />
            ) : unanswered.length === 0 ? (
              <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground"><CircleCheckIcon className="size-4" /> Nothing pending.</p>
            ) : (
              <ul>
                {unanswered.map((u) => (
                  <li key={u.id} className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      className="h-auto min-w-0 flex-1 justify-start py-2 text-left font-normal whitespace-normal"
                      onClick={() => setSelected(u.conversation_id)}
                    >
                      {u.query}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => resolve(u.id)}><CheckIcon /> Done</Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Conversations</CardTitle></CardHeader>
          <CardContent className="max-h-128 overflow-y-auto px-3">
            {rowsLoading ? (
              <ListSkeleton />
            ) : rows.length === 0 ? (
              <p className="px-3 text-sm text-muted-foreground">No conversations yet.</p>
            ) : (
              <ul className="space-y-1">
                {rows.map((r) => (
                  <li key={r.id}>
                    {/* render={<button/>} makes the whole row one real, keyboard-friendly button */}
                    <Item
                      size="xs"
                      render={<button type="button" />}
                      aria-pressed={selected === r.id}
                      className="text-left hover:bg-muted/60 aria-pressed:bg-muted"
                      onClick={() => setSelected(r.id)}
                    >
                      <ItemContent className="min-w-0">
                        <ItemTitle className="flex w-full">
                          <span className="min-w-0 flex-1 truncate">{r.title}</span>
                          {r.status === 'escalated' && <Badge>escalated</Badge>}
                          {/* the staff member deleted it from their list; we keep it here for support */}
                          {r.deleted_at && <Badge variant="outline">deleted by user</Badge>}
                        </ItemTitle>
                        <ItemDescription className="line-clamp-none text-xs">
                          {r.user_name ?? r.user_email ?? r.user_phone} · {r.message_count} msgs ·{' '}
                          <ThumbsUpIcon className="inline size-3" aria-label="Helpful" /> {r.thumbs_up}{' '}
                          <ThumbsDownIcon className="inline size-3" aria-label="Not helpful" /> {r.thumbs_down}
                          {r.low_confidence > 0 && ` · ${r.low_confidence} unsure`} · {new Date(r.updated_at).toLocaleString()}
                        </ItemDescription>
                      </ItemContent>
                    </Item>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* on wide screens the transcript stays in view and scrolls by itself */}
      <Card className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6.5rem)]">
        {selected ? (
          <>
            <CardHeader><CardTitle className="truncate">{selectedRow?.title ?? 'Conversation'}</CardTitle></CardHeader>
            <CardContent className="min-h-0 overflow-y-auto"><MessageList messages={messages} streaming={null} /></CardContent>
          </>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><MessageSquareTextIcon /></EmptyMedia>
              <EmptyTitle>No conversation selected</EmptyTitle>
              <EmptyDescription>Select a conversation to read it.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </Card>
    </div>
  );
}

const ListSkeleton = () => (
  <div className="space-y-3 px-3" role="status" aria-label="Loading">
    <Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" />
  </div>
);
