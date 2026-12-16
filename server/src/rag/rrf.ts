/**
 * Reciprocal-rank fusion: merges several ranked id lists into one.
 * score(id) = Σ 1 / (k + rank), rank starting at 1. k = 60 is the usual default.
 */
export function rrfMerge(lists: string[][], k = 60): { id: string; score: number }[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));
  }
  return [...scores.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}

/** Latin keywords from a query, OR-ed for to_tsquery. Hindi script is left to vector search. */
export function keywordQuery(q: string): string | null {
  const stop = new Set(['the', 'a', 'an', 'is', 'are', 'to', 'of', 'in', 'on', 'my', 'i', 'it', 'and', 'or',
    'how', 'what', 'why', 'do', 'does', 'can', 'not', 'nahi', 'hai', 'ho', 'raha', 'rahi', 'kya', 'kaise', 'me', 'mein']);
  const words = [...new Set(q.toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter((w) => w.length > 1 && !stop.has(w));
  return words.length ? words.join(' | ') : null;
}
