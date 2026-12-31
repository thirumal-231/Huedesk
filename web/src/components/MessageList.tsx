import { useEffect, useRef } from 'react';
import { HeadsetIcon, ThumbsDownIcon, ThumbsUpIcon } from 'lucide-react';
import Markdown from 'react-markdown';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import { Message as MessageRow, MessageContent } from '@/components/ui/message';
import { Spinner } from '@/components/ui/spinner';
import { Toggle } from '@/components/ui/toggle';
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
    <div className="flex flex-col gap-6">
      {messages.map((m) =>
        m.role === 'system' ? (
          <Marker key={m.id} className="justify-center text-center text-xs">
            <MarkerIcon><HeadsetIcon /></MarkerIcon>
            <MarkerContent>{m.content}</MarkerContent>
          </Marker>
        ) : m.role === 'user' ? (
          <MessageRow key={m.id} align="end">
            <MessageContent>
              {/* a few old messages were photos without any text, so their content is empty */}
              <Bubble align="end"><BubbleContent className="whitespace-pre-wrap">{m.content || '(no text)'}</BubbleContent></Bubble>
            </MessageContent>
          </MessageRow>
        ) : (
          <MessageRow key={m.id}>
            <MessageContent>
              <Answer text={m.content} />
              {m.sources.length > 0 && <SourceChips sources={m.sources} />}
              {onFeedback && (
                <div className="-ml-2 flex items-center gap-1">
                  <Toggle
                    size="sm" aria-label="Helpful" title="Helpful" className="text-muted-foreground aria-pressed:text-foreground"
                    pressed={m.feedback === 'up'}
                    onPressedChange={(pressed) => onFeedback(m.id, pressed ? 'up' : null)}
                  >
                    <ThumbsUpIcon />
                  </Toggle>
                  <Toggle
                    size="sm" aria-label="Not helpful" title="Not helpful" className="text-muted-foreground aria-pressed:text-foreground"
                    pressed={m.feedback === 'down'}
                    onPressedChange={(pressed) => onFeedback(m.id, pressed ? 'down' : null)}
                  >
                    <ThumbsDownIcon />
                  </Toggle>
                  {(m.lowConfidence || m.feedback === 'down') && onEscalate && !escalated && (
                    <Button variant="outline" size="sm" className="ml-1" onClick={onEscalate}><HeadsetIcon /> Talk to support</Button>
                  )}
                </div>
              )}
            </MessageContent>
          </MessageRow>
        ),
      )}
      {streaming !== null && (
        <MessageRow>
          <MessageContent>
            {streaming ? (
              <Answer text={streaming} />
            ) : (
              <Marker role="status"><Spinner /><MarkerContent>Looking that up…</MarkerContent></Marker>
            )}
          </MessageContent>
        </MessageRow>
      )}
      <div ref={end} />
    </div>
  );
}

/** A bot reply: Markdown on the plain page background ("ghost" = no bubble colour). */
function Answer({ text }: { text: string }) {
  return (
    <Bubble variant="ghost">
      <BubbleContent className="prose-chat"><Markdown>{text}</Markdown></BubbleContent>
    </Bubble>
  );
}
