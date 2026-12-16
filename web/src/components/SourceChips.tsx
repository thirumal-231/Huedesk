import type { Source } from '../lib/api';

/** Shows which documents the answer came from, numbered to match the [n] citations. */
export default function SourceChips({ sources }: { sources: Source[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {sources.map((s, i) => (
        <span
          key={s.chunkId}
          title={s.heading ?? s.title}
          className="max-w-[16rem] truncate rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600"
        >
          [{i + 1}] {s.title}{s.heading ? ` › ${s.heading}` : ''}
        </span>
      ))}
    </div>
  );
}
