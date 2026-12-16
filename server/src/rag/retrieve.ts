import { env } from '../config.js';
import { pool } from '../db/index.js';
import { embed } from '../llm/index.js';
import { keywordQuery, rrfMerge } from './rrf.js';

export type RetrievedChunk = {
  id: string;
  documentId: string;
  title: string;
  heading: string | null;
  content: string;
  similarity: number; // cosine similarity from the vector search (0 if it only matched by keyword)
};

export type Retrieval = { chunks: RetrievedChunk[]; topSimilarity: number };

const CANDIDATES = 20;

export async function retrieve(query: string, topK = env.RAG_TOP_K): Promise<Retrieval> {
  const [vec] = await embed([query]);
  const vecLiteral = `[${vec!.join(',')}]`;

  const vectorHits = pool.query<{ id: string; similarity: number }>(
    `SELECT c.id, 1 - (c.embedding <=> $1::vector) AS similarity
     FROM chunks c JOIN documents d ON d.id = c.document_id AND d.status = 'ready'
     ORDER BY c.embedding <=> $1::vector
     LIMIT $2`,
    [vecLiteral, CANDIDATES],
  );

  const kw = keywordQuery(query);
  const keywordHits = kw
    ? pool.query<{ id: string }>(
        `SELECT c.id
         FROM chunks c JOIN documents d ON d.id = c.document_id AND d.status = 'ready',
              to_tsquery('english', $1) q
         WHERE c.tsv @@ q
         ORDER BY ts_rank_cd(c.tsv, q) DESC
         LIMIT $2`,
        [kw, CANDIDATES],
      )
    : Promise.resolve({ rows: [] as { id: string }[] });

  const [v, k] = await Promise.all([vectorHits, keywordHits]);
  const simById = new Map(v.rows.map((r) => [r.id, Number(r.similarity)]));
  const fused = rrfMerge([v.rows.map((r) => r.id), k.rows.map((r) => r.id)]).slice(0, topK);
  if (!fused.length) return { chunks: [], topSimilarity: 0 };

  const { rows } = await pool.query(
    `SELECT c.id, c.document_id, d.title, c.heading, c.content
     FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE c.id = ANY($1::uuid[])`,
    [fused.map((f) => f.id)],
  );
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const chunks = fused
    .map((f) => byId.get(f.id))
    .filter(Boolean)
    .map((r) => ({
      id: r.id,
      documentId: r.document_id,
      title: r.title,
      heading: r.heading,
      content: r.content,
      similarity: simById.get(r.id) ?? 0,
    }));
  return { chunks, topSimilarity: Math.max(0, ...v.rows.map((r) => Number(r.similarity))) };
}
