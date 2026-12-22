import { useEffect, useState } from 'react';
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

  useEffect(() => {
    request<Row[]>('/admin/conversations').then(setRows).catch(() => {});
    request<Unanswered[]>('/admin/unanswered').then(setUnanswered).catch(() => {});
  }, [request]);

  useEffect(() => {
    if (selected) request<Message[]>(`/admin/conversations/${selected}/messages`).then(setMessages).catch(() => {});
  }, [selected, request]);

  const resolve = async (id: string) => {
    await request(`/admin/unanswered/${id}/resolve`, { method: 'POST' });
    setUnanswered((u) => u.filter((x) => x.id !== id));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-6">
        <section className="rounded-xl border bg-white shadow-sm">
          <h2 className="border-b p-3 font-semibold">Unanswered questions <span className="text-slate-400">({unanswered.length})</span></h2>
          <p className="px-3 pt-2 text-xs text-slate-500">The bot found nothing reliable for these. Add or improve a document, then mark them done.</p>
          <ul className="max-h-72 overflow-y-auto p-2">
            {unanswered.map((u) => (
              <li key={u.id} className="flex items-start gap-2 rounded-lg p-2 hover:bg-slate-50">
                <button onClick={() => setSelected(u.conversation_id)} className="flex-1 text-left text-sm">{u.query}</button>
                <button onClick={() => resolve(u.id)} className="text-xs text-indigo-600 hover:underline">Done</button>
              </li>
            ))}
            {unanswered.length === 0 && <li className="p-2 text-sm text-slate-400">Nothing pending.</li>}
          </ul>
        </section>

        <section className="rounded-xl border bg-white shadow-sm">
          <h2 className="border-b p-3 font-semibold">Conversations</h2>
          <ul className="max-h-[32rem] overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => setSelected(r.id)}
                  className={`w-full border-b p-3 text-left text-sm last:border-0 ${selected === r.id ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="flex-1 truncate font-medium">{r.title}</span>
                    {r.status === 'escalated' && <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800">escalated</span>}
                    {/* the staff member deleted it from their list; we keep it here for support */}
                    {r.deleted_at && <span className="rounded-full bg-slate-100 px-2 text-xs text-slate-500">deleted by user</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {r.user_name ?? r.user_email ?? r.user_phone} · {r.message_count} msgs · 👍 {r.thumbs_up} 👎 {r.thumbs_down}
                    {r.low_confidence > 0 && ` · ${r.low_confidence} unsure`} · {new Date(r.updated_at).toLocaleString()}
                  </div>
                </button>
              </li>
            ))}
            {rows.length === 0 && <li className="p-3 text-sm text-slate-400">No conversations yet.</li>}
          </ul>
        </section>
      </div>

      <section className="rounded-xl border bg-slate-50 p-4">
        {selected ? <MessageList messages={messages} streaming={null} /> : <p className="text-sm text-slate-400">Select a conversation to read it.</p>}
      </section>
    </div>
  );
}
