import { useState } from 'react';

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
      className="flex items-end gap-2 border-t bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      {/* Phase 2/4: attach image/video and voice buttons go here */}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
        rows={1}
        placeholder="Describe your problem… (English or हिंदी)"
        className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-xl border px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="h-11 rounded-xl bg-indigo-600 px-4 font-medium text-white disabled:opacity-40"
      >
        Send
      </button>
    </form>
  );
}
