// Background ingestion worker. The documents table is the queue: rows with status 'queued' are
// claimed with FOR UPDATE SKIP LOCKED, so several server instances can run this safely and
// nothing is lost on restart.
import { eq } from 'drizzle-orm';
import { env } from '../config.js';
import { db, pool, schema } from '../db/index.js';
import { getObject } from '../lib/storage.js';
import { embed } from '../llm/index.js';
import { chunkText, embeddingInput } from './chunk.js';
import { kindFor, parseToText } from './parse.js';

async function claimNext(): Promise<schema.Document | null> {
  const { rows } = await pool.query(
    `UPDATE documents SET status = 'processing', error = NULL, updated_at = now()
     WHERE id = (SELECT id FROM documents WHERE status = 'queued' ORDER BY created_at
                 FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING id`,
  );
  if (!rows[0]) return null;
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, rows[0].id));
  return doc ?? null;
}

export async function ingestDocument(doc: schema.Document) {
  const kind = kindFor(doc.mime, doc.fileName);
  if (!kind) throw new Error(`Unsupported file type ${doc.mime}`);
  const text = await parseToText(await getObject(doc.fileKey), kind);
  if (!text) throw new Error('No text found in file (scanned PDFs need OCR first)');

  const chunks = chunkText(text, { maxTokens: env.CHUNK_MAX_TOKENS, overlapTokens: env.CHUNK_OVERLAP_TOKENS });
  const vectors = await embed(chunks.map((c) => embeddingInput(doc.title, c)));

  await db.transaction(async (tx) => {
    await tx.delete(schema.chunks).where(eq(schema.chunks.documentId, doc.id));
    if (chunks.length) {
      await tx.insert(schema.chunks).values(
        chunks.map((c, i) => ({ documentId: doc.id, ...c, embedding: vectors[i]! })),
      );
    }
    await tx
      .update(schema.documents)
      .set({ status: 'ready', chunkCount: chunks.length, error: null, updatedAt: new Date() })
      .where(eq(schema.documents.id, doc.id));
  });
  return chunks.length;
}

export function startIngestWorker({ intervalMs = 2000 } = {}) {
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      for (let doc = await claimNext(); doc && !stopped; doc = await claimNext()) {
        try {
          const n = await ingestDocument(doc);
          console.log(`[ingest] ${doc.title}: ${n} chunks`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[ingest] ${doc.title} failed:`, msg);
          await db
            .update(schema.documents)
            .set({ status: 'failed', error: msg.slice(0, 1000), updatedAt: new Date() })
            .where(eq(schema.documents.id, doc.id));
        }
      }
    } catch (err) {
      console.error('[ingest] worker error', err);
    } finally {
      running = false;
    }
  };
  // documents left 'processing' by a crash go back to the queue
  void pool.query(`UPDATE documents SET status = 'queued' WHERE status = 'processing'`).then(tick);
  const timer = setInterval(tick, intervalMs);
  poke = tick;
  return { stop: () => { stopped = true; clearInterval(timer); } };
}

let poke: () => Promise<void> = async () => {};
/** Start processing right away instead of waiting for the next poll (called after an upload). */
export const pokeWorker = () => void poke();
