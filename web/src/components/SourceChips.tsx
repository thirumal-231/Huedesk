import { Badge } from '@/components/ui/badge';
import type { Source } from '../lib/api';

/** Shows which documents the answer came from, numbered to match the [n] citations. */
export default function SourceChips({ sources }: { sources: Source[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {sources.map((s, i) => (
        <Badge key={s.chunkId} variant="outline" title={s.heading ?? s.title} className="max-w-64 justify-start font-normal text-muted-foreground">
          <span className="font-medium text-foreground">{i + 1}</span>
          <span className="truncate">{s.title}{s.heading ? ` › ${s.heading}` : ''}</span>
        </Badge>
      ))}
    </div>
  );
}
