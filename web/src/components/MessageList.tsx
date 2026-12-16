import { useEffect, useRef } from 'react';
import Markdown from 'react-markdown';
import type { Message } from '../lib/api';
import SourceChips from './SourceChips';

type Props = {
  messages: Message[];
  streaming: string | null; // partial answer while the reply streams in
  onFeedback?: (id: string, value: 'up' | 'down' | null) => void;
  onEscalate?: () => void;
  escalated?: boolean;
};

export default function MessageList({ messages, streaming, onFeedback, onEscalate, escalated }: Props) {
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
          <div key={m.id} className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2 text-white">
            {m.content}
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
          {streaming ? <Markdown>{streaming}</Markdown> : <span className="animate-pulse text-slate-400">Looking that up…</span>}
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
