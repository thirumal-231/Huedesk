import { randomUUID } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../config.js';
import { db, schema } from '../db/index.js';
import type { Attachment, Source } from '../db/schema.js';
import { sniffImage } from '../lib/image.js';
import { getObject, putObject } from '../lib/storage.js';
import { chat, chatStream, describeImage, stripThinking } from '../llm/index.js';
import { buildAnswerMessages, buildRewriteMessages, detectLang, notSureMessage, withPhoto } from '../rag/prompt.js';
import { retrieve } from '../rag/retrieve.js';
import { detectSmallTalk, smallTalkReply } from '../rag/smalltalk.js';

export const chatRouter = Router();

async function ownConversation(req: Request, res: Response) {
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(
      eq(schema.conversations.id, String(req.params.id)),
      eq(schema.conversations.userId, req.user!.id),
      isNull(schema.conversations.deletedAt), // deleted chats behave as if they don't exist
    ));
  if (!conv) res.status(404).json({ error: 'Conversation not found' });
  return conv;
}

chatRouter.get('/conversations', async (req, res) => {
  const rows = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.userId, req.user!.id), isNull(schema.conversations.deletedAt)))
    .orderBy(desc(schema.conversations.updatedAt))
    .limit(100);
  res.json(rows);
});

chatRouter.post('/conversations', async (req, res) => {
  const [conv] = await db.insert(schema.conversations).values({ userId: req.user!.id }).returning();
  res.status(201).json(conv);
});

const renameBody = z.object({ title: z.string().trim().min(1).max(120) });

// Rename a chat. updatedAt is left alone so renaming doesn't move it to the top of the list.
chatRouter.patch('/conversations/:id', async (req, res) => {
  const parsed = renameBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'title is required (max 120 chars)' });
  const conv = await ownConversation(req, res);
  if (!conv) return;
  const [updated] = await db
    .update(schema.conversations)
    .set({ title: parsed.data.title })
    .where(eq(schema.conversations.id, conv.id))
    .returning();
  res.json(updated);
});

// "Delete" for the owner = hide it. The data stays for admins (see migration 002).
chatRouter.delete('/conversations/:id', async (req, res) => {
  const conv = await ownConversation(req, res);
  if (!conv) return;
  await db.update(schema.conversations).set({ deletedAt: new Date() }).where(eq(schema.conversations.id, conv.id));
  res.status(204).end();
});

chatRouter.get('/conversations/:id/messages', async (req, res) => {
  const conv = await ownConversation(req, res);
  if (!conv) return;
  const rows = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(asc(schema.messages.createdAt));
  res.json({ conversation: conv, messages: rows });
});

const sendBody = z.object({ content: z.string().trim().max(4000).default('') });

// Photos arrive as multipart form data (field "image"). The browser already shrinks them to
// a JPEG of at most ~1600px, so 10 MB is generous; it also caps what someone could upload.
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });

// Runs multer, but answers a too-large or malformed upload with a clear 400 instead of a 500.
function acceptImage(req: Request, res: Response, next: NextFunction) {
  imageUpload.single('image')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (max 10 MB)' : 'Could not read the photo upload';
      return res.status(400).json({ error: msg });
    }
    next(err);
  });
}

/** Message text the text-only models see: what was typed plus what any photo showed. */
function historyText(m: { content: string; attachments: Attachment[] }) {
  return withPhoto(m.content, m.attachments.map((a) => a.description).filter(Boolean).join(' ') || null);
}

/**
 * Sends a message (optionally with one photo) and streams the answer back as Server-Sent Events:
 *   event: user    data: { message }                the saved user message
 *   event: status  data: { text }                   progress note, e.g. while reading the photo
 *   event: token   data: { t }                      a piece of the answer
 *   event: done    data: { message }                the saved assistant message (with sources)
 *   event: error   data: { error }
 */
chatRouter.post('/conversations/:id/messages', acceptImage, async (req, res) => {
  const parsed = sendBody.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'message is too long (max 4000 chars)' });
  const question = parsed.data.content;
  const file = req.file;
  if (!question && !file) return res.status(400).json({ error: 'Type a message or attach a photo' });
  const image = file ? sniffImage(file.buffer) : null;
  if (file && !image) return res.status(400).json({ error: 'Only JPEG or PNG photos are supported' });

  const conv = await ownConversation(req, res);
  if (!conv) return;

  const history = (
    await db
      .select({ role: schema.messages.role, content: schema.messages.content, attachments: schema.messages.attachments })
      .from(schema.messages)
      .where(and(eq(schema.messages.conversationId, conv.id), inArray(schema.messages.role, ['user', 'assistant'])))
      .orderBy(desc(schema.messages.createdAt))
      .limit(6)
  )
    .reverse()
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: historyText(m) }));

  // Store the photo before answering, so a storage failure is a normal error, not a broken stream.
  const attachments: Attachment[] = [];
  if (file && image) {
    const key = `chat-images/${conv.id}/${randomUUID()}.${image.ext}`;
    await putObject(key, file.buffer, image.mime);
    attachments.push({ key, mime: image.mime, size: file.size, description: null });
  }

  const [userMsg] = await db
    .insert(schema.messages)
    .values({ conversationId: conv.id, role: 'user', content: question, attachments })
    .returning();
  // The first message names the chat. A photo-only message is "📷 Photo" until we know what it shows.
  const titleFrom = (text: string) => text.slice(0, 60) + (text.length > 60 ? '…' : '');
  await db
    .update(schema.conversations)
    .set({ updatedAt: new Date(), ...(history.length === 0 ? { title: titleFrom(question || '📷 Photo') } : {}) })
    .where(eq(schema.conversations.id, conv.id));

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const abort = new AbortController();
  res.on('close', () => abort.abort());

  send('user', { message: userMsg });

  try {
    // Read the photo first: its description feeds the search, the answer and later follow-ups.
    let photo: string | null = null;
    if (file && attachments[0]) {
      send('status', { text: 'Looking at your photo…' });
      photo = await describeImage(file.buffer, question);
      attachments[0].description = photo;
      await db.update(schema.messages).set({ attachments }).where(eq(schema.messages.id, userMsg!.id));
    }

    // A photo-only first message: name the chat after what the photo shows.
    if (history.length === 0 && !question && photo) {
      const firstLine = photo.split('\n')[0]!.replace(/^[-*\s]+/, '');
      await db.update(schema.conversations).set({ title: titleFrom(`📷 ${firstLine}`) }).where(eq(schema.conversations.id, conv.id));
    }

    // "hi", "thanks", "who are you?" → fixed friendly reply, no search, no LLM call.
    const smallTalk = photo ? null : detectSmallTalk(question);
    if (smallTalk) {
      const answer = smallTalkReply(smallTalk);
      send('token', { t: answer });
      const [assistantMsg] = await db
        .insert(schema.messages)
        .values({ conversationId: conv.id, role: 'assistant', content: answer, sources: [] })
        .returning();
      send('done', { message: assistantMsg });
      return; // `finally` below still runs and closes the stream
    }

    // A follow-up or a photo gets rewritten into one focused search query.
    const searchQuery = history.length || photo
      ? (await chat(buildRewriteMessages(history, question, photo))) || withPhoto(question, photo)
      : question;
    const { chunks, topSimilarity } = await retrieve(searchQuery);
    const lowConfidence = chunks.length === 0 || topSimilarity < env.RAG_MIN_SIMILARITY;

    let answer = '';
    if (lowConfidence) {
      answer = notSureMessage(detectLang(question));
      send('token', { t: answer });
    } else {
      for await (const t of chatStream(buildAnswerMessages(history, question, chunks, photo), abort.signal)) {
        answer += t;
        send('token', { t });
      }
      answer = stripThinking(answer).trim();
    }

    const sources: Source[] = lowConfidence
      ? []
      : chunks.map((c) => ({ chunkId: c.id, documentId: c.documentId, title: c.title, heading: c.heading, score: c.similarity }));
    const [assistantMsg] = await db
      .insert(schema.messages)
      .values({ conversationId: conv.id, role: 'assistant', content: answer, sources, lowConfidence })
      .returning();
    if (lowConfidence) {
      const query = question || `[photo] ${photo ?? ''}`.slice(0, 300);
      await db.insert(schema.unansweredQuestions).values({ messageId: userMsg!.id, query, topScore: topSimilarity });
    }
    send('done', { message: assistantMsg });
  } catch (err) {
    if (!abort.signal.aborted) {
      console.error('[chat] failed', err);
      send('error', { error: 'The assistant is unavailable right now. Please try again or tap "Talk to support".' });
    }
  } finally {
    res.end();
  }
});

// Serves a message's photo. Only the chat's owner or an admin may see it.
chatRouter.get('/messages/:id/attachments/:index', async (req, res) => {
  const [row] = await db
    .select({ attachments: schema.messages.attachments, userId: schema.conversations.userId, deletedAt: schema.conversations.deletedAt })
    .from(schema.messages)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.messages.conversationId))
    .where(eq(schema.messages.id, String(req.params.id)));
  const isOwner = row && row.userId === req.user!.id && !row.deletedAt;
  const att = row?.attachments[Number(req.params.index)];
  if (!row || !att || !(isOwner || req.user!.role === 'admin')) return res.status(404).json({ error: 'Photo not found' });
  const body = await getObject(att.key);
  res.set({ 'content-type': att.mime, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
  res.send(body);
});

chatRouter.post('/messages/:id/feedback', async (req, res) => {
  const value = req.body?.value;
  if (value !== 'up' && value !== 'down' && value !== null) return res.status(400).json({ error: 'value must be up, down or null' });
  // only on assistant messages in the caller's own conversations
  const [msg] = await db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.messages.conversationId))
    .where(and(eq(schema.messages.id, req.params.id), eq(schema.conversations.userId, req.user!.id), eq(schema.messages.role, 'assistant')));
  if (!msg) return res.status(404).json({ error: 'Message not found' });
  await db.update(schema.messages).set({ feedback: value }).where(eq(schema.messages.id, msg.id));
  res.status(204).end();
});

// Phase 1 stub: marks the conversation for a human. Phase 3 adds the live agent inbox.
chatRouter.post('/conversations/:id/escalate', async (req, res) => {
  const conv = await ownConversation(req, res);
  if (!conv) return;
  await db.update(schema.conversations).set({ status: 'escalated', updatedAt: new Date() }).where(eq(schema.conversations.id, conv.id));
  const [msg] = await db
    .insert(schema.messages)
    .values({
      conversationId: conv.id,
      role: 'system',
      content: 'Your request has been sent to the Novac support team. Someone will contact you soon.',
    })
    .returning();
  res.json({ message: msg });
});
