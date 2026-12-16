// Heading-aware chunker. Pure function, no I/O, so it's easy to test.

export type Chunk = { ordinal: number; heading: string | null; content: string; tokenCount: number };

/** Rough token estimate (≈4 chars per token for English). Good enough for sizing chunks. */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

type Section = { heading: string | null; body: string };

export function splitSections(text: string): Section[] {
  const sections: Section[] = [];
  let heading: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    const body = lines.join('\n').trim();
    if (body) sections.push({ heading, body });
    lines = [];
  };
  for (const line of text.split('\n')) {
    const m = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (m) {
      flush();
      heading = m[1]!.trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

/** Breaks an oversized paragraph into sentence groups, then hard word splits as a last resort. */
function splitLong(para: string, maxTokens: number): string[] {
  if (estimateTokens(para) <= maxTokens) return [para];
  const sentences = para.match(/[^.!?।]+[.!?।]+|\S[^.!?।]*$/g) ?? [para];
  const out: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (estimateTokens(s) > maxTokens) {
      if (cur) { out.push(cur.trim()); cur = ''; }
      const words = s.split(/\s+/);
      let piece = '';
      for (const w of words) {
        if (estimateTokens(piece + ' ' + w) > maxTokens && piece) { out.push(piece.trim()); piece = ''; }
        piece += ' ' + w;
      }
      if (piece.trim()) out.push(piece.trim());
      continue;
    }
    if (estimateTokens(cur + s) > maxTokens && cur) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function chunkText(
  text: string,
  { maxTokens = 600, overlapTokens = 100 }: { maxTokens?: number; overlapTokens?: number } = {},
): Chunk[] {
  const chunks: Chunk[] = [];
  for (const { heading, body } of splitSections(text)) {
    const paras = body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .flatMap((p) => splitLong(p, maxTokens));

    let cur: string[] = [];
    let curTokens = 0;
    const emit = () => {
      const content = cur.join('\n\n');
      chunks.push({ ordinal: chunks.length, heading, content, tokenCount: estimateTokens(content) });
      // carry trailing paragraphs forward as overlap, so steps split across chunks keep context
      const carry: string[] = [];
      let carryTokens = 0;
      for (let i = cur.length - 1; i >= 0; i--) {
        const t = estimateTokens(cur[i]!);
        if (carryTokens + t > overlapTokens) break;
        carry.unshift(cur[i]!);
        carryTokens += t;
      }
      cur = carry;
      curTokens = carryTokens;
    };

    for (const p of paras) {
      const t = estimateTokens(p);
      if (curTokens + t > maxTokens && curTokens > 0) {
        const before = cur.length;
        emit();
        // if the whole chunk was carried as overlap, drop it to guarantee progress
        if (cur.length === before) { cur = []; curTokens = 0; }
      }
      cur.push(p);
      curTokens += t;
    }
    if (cur.length) {
      // skip a tail that is nothing but overlap already emitted
      const last = chunks.at(-1);
      const content = cur.join('\n\n');
      if (!(last && last.heading === heading && last.content.endsWith(content))) emit();
    }
  }
  return chunks;
}

/** Text that gets embedded: document title and section give the vector context. */
export function embeddingInput(docTitle: string, c: Pick<Chunk, 'heading' | 'content'>) {
  return `${docTitle}${c.heading ? ` > ${c.heading}` : ''}\n\n${c.content}`;
}
