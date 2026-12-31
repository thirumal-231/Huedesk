import { useState } from 'react';
import { ArrowUpIcon } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';

export default function Composer({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const submit = () => {
    const t = text.trim();
    if (!t || disabled) return;
    onSend(t);
    setText('');
  };
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      // env(safe-area-inset-bottom) keeps the box above the iPhone home bar
      className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <InputGroup>
        {/* the shadcn textarea grows with its text; max-h-40 is where it starts to scroll */}
        <InputGroupTextarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          rows={1}
          aria-label="Your message"
          placeholder="Describe your problem… (English or हिंदी)"
          className="max-h-40 min-h-12 py-3 pl-4"
        />
        <InputGroupAddon align="inline-end" className="self-end">
          <InputGroupButton type="submit" variant="default" size="icon-sm" disabled={disabled || !text.trim()} aria-label="Send" title="Send">
            <ArrowUpIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
