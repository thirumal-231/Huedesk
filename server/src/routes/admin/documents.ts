import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { desc, eq } from 'drizzle-orm';
import { db, schema } from '../../db/index.js';
import { deleteObject, putObject } from '../../lib/storage.js';
import { kindFor } from '../../ingest/parse.js';
import { pokeWorker } from '../../ingest/worker.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const documentsRouter = Router();

documentsRouter.get('/', async (_req, res) => {
  const rows = await db.select().from(schema.documents).orderBy(desc(schema.documents.createdAt));
  res.json(rows);
});

documentsRouter.post('/', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'file is required' });
  // multer gives latin1-decoded names; recover UTF-8 (e.g. Hindi file names)
  const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
  const kind = kindFor(file.mimetype, fileName);
  if (!kind) return res.status(400).json({ error: 'Only PDF, DOCX, Markdown and TXT files are supported' });

  const title = (typeof req.body?.title === 'string' && req.body.title.trim()) || fileName.replace(/\.[^.]+$/, '');
  const fileKey = `documents/${randomUUID()}.${kind}`;
  await putObject(fileKey, file.buffer, file.mimetype);
  const [doc] = await db
    .insert(schema.documents)
    .values({ title, fileKey, fileName, mime: file.mimetype, sizeBytes: file.size, uploadedBy: req.user!.id })
    .returning();
  pokeWorker();
  res.status(201).json(doc);
});

documentsRouter.post('/:id/reindex', async (req, res) => {
  const [doc] = await db
    .update(schema.documents)
    .set({ status: 'queued', error: null, updatedAt: new Date() })
    .where(eq(schema.documents.id, req.params.id))
    .returning();
  if (!doc) return res.status(404).json({ error: 'Not found' });
  pokeWorker();
  res.json(doc);
});

documentsRouter.delete('/:id', async (req, res) => {
  const [doc] = await db.delete(schema.documents).where(eq(schema.documents.id, req.params.id)).returning();
  if (!doc) return res.status(404).json({ error: 'Not found' });
  await deleteObject(doc.fileKey).catch((err) => console.warn('[documents] storage delete failed', err));
  res.status(204).end();
});
