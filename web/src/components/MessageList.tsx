import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { useApi, type Message } from '../lib/api';
import SourceChips from './SourceChips';

type Props = {
  messages: Message[];
  streaming: string | null; // partial answer while the reply streams in
  status?: string | null; // progress note before the answer starts, e.g. "Looking at your photo…"
  onFeedback?: (id: string, value: 'up' | 'down' | null) => void;
  onEscalate?: () => void;
  escalated?: boolean;
};

export default function MessageList({ messages, streaming, status, onFeedback, onEscalate, escalated }: Props) {
  const end = useRef<HTMLDivElement>(null);
  // Braces matter: an effect may only return a cleanup function, and Chrome's
  // scrollIntoView() now returns a Promise, which React would try to call and crash.
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streaming]);

  return (
    <div className="flex flex-col gap-3">
      {messages.map((m) =>
        m.role === 'system' ? (
          <div key={m.id} className="self-center rounded-full bg-amber-100 px-3 py-1 text-center text-xs text-amber-800">{m.content}</div>
        ) : m.role === 'user' ? (
          <div key={m.id} className="flex max-w-[85%] flex-col items-end gap-1 self-end">
            {m.localImageUrl ? (
              <PhotoThumb src={m.localImageUrl} />
            ) : (
              m.attachments?.map((a, i) => <MessagePhoto key={i} messageId={m.id} index={i} alt={a.description ?? 'Attached photo'} />)
            )}
            {m.content && (
              <div className="whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2 text-white">{m.content}</div>
            )}
          </div>
        ) : (
          <div key={m.id} className="max-w-[90%] self-start">
            <div className="prose-chat rounded-2xl rounded-bl-sm border bg-white px-4 py-2 shadow-sm">
              <Markdown>{m.content}</Markdown>
            </div>
            {m.sources.length > 0 && <SourceChips sources={m.sources} />}
            {onFeedback && (
              <div className="mt-1 flex items-center gap-1 text-sm">
                <FeedbackButton active={m.feedback === 'up'} label="Helpful" onClick={() => onFeedback(m.id, m.feedback === 'up' ? null : 'up')}>👍</FeedbackButton>
                <FeedbackButton active={m.feedback === 'down'} label="Not helpful" onClick={() => onFeedback(m.id, m.feedback === 'down' ? null : 'down')}>👎</FeedbackButton>
                {(m.lowConfidence || m.feedback === 'down') && onEscalate && !escalated && (
                  <button onClick={onEscalate} className="ml-2 rounded-full border border-indigo-300 px-3 py-0.5 text-xs text-indigo-700 hover:bg-indigo-50">
                    Talk to support
                  </button>
                )}
              </div>
            )}
          </div>
        ),
      )}
      {streaming !== null && (
        <div className="prose-chat max-w-[90%] self-start rounded-2xl rounded-bl-sm border bg-white px-4 py-2 shadow-sm">
          {streaming ? <Markdown>{streaming}</Markdown> : <span className="animate-pulse text-slate-400">{status ?? 'Looking that up…'}</span>}
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function FeedbackButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`rounded px-1.5 py-0.5 ${active ? 'bg-indigo-100' : 'opacity-50 hover:opacity-100'}`}
    >
      {children}
    </button>
  );
}

/** Loads a saved chat photo through the API (it needs the sign-in token, so a plain <img src> won't do). */
function MessagePhoto({ messageId, index, alt }: { messageId: string; index: number; alt: string }) {
  const { fetchObjectUrl } = useApi();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let cancelled = false;
    fetchObjectUrl(`/messages/${messageId}/attachments/${index}`)
      .then((u) => { made = u; if (cancelled) URL.revokeObjectURL(u); else setUrl(u); })
      .catch(() => setFailed(true));
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [messageId, index, fetchObjectUrl]);
  if (failed) return <div className="rounded-xl border bg-slate-100 px-3 py-2 text-xs text-slate-500">Photo unavailable</div>;
  if (!url) return <div className="h-40 w-56 animate-pulse rounded-xl bg-slate-200" />;
  return <PhotoThumb src={url} alt={alt} />;
}

/** A photo in the conversation; tap to open it full size. */
function PhotoThumb({ src, alt = 'Attached photo' }: { src: string; alt?: string }) {
  return (
    <a href={src} target="_blank" rel="noreferrer">
      <img src={src} alt={alt} className="max-h-64 max-w-full rounded-xl border object-contain" />
    </a>
  );
}
