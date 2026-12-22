import { Router, type Request, type Response } from 'express';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../config.js';
import { db, schema } from '../db/index.js';
import type { Source } from '../db/schema.js';
import { chat, chatStream, stripThinking } from '../llm/index.js';
import { buildAnswerMessages, buildRewriteMessages, detectLang, notSureMessage } from '../rag/prompt.js';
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

const sendBody = z.object({ content: z.string().trim().min(1).max(4000) });

/**
 * Sends a message and streams the answer back as Server-Sent Events:
 *   event: user   data: { message }                 the saved user message
 *   event: token  data: { t }                       a piece of the answer
 *   event: done   data: { message }                 the saved assistant message (with sources)
 *   event: error  data: { error }
 */
chatRouter.post('/conversations/:id/messages', async (req, res) => {
  const parsed = sendBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'content is required (max 4000 chars)' });
  const conv = await ownConversation(req, res);
  if (!conv) return;
  const question = parsed.data.content;

  const history = (
    await db
      .select({ role: schema.messages.role, content: schema.messages.content })
      .from(schema.messages)
      .where(and(eq(schema.messages.conversationId, conv.id), inArray(schema.messages.role, ['user', 'assistant'])))
      .orderBy(desc(schema.messages.createdAt))
      .limit(6)
  ).reverse() as { role: 'user' | 'assistant'; content: string }[];

  const [userMsg] = await db
    .insert(schema.messages)
    .values({ conversationId: conv.id, role: 'user', content: question })
    .returning();
  await db
    .update(schema.conversations)
    .set({
      updatedAt: new Date(),
      ...(history.length === 0 ? { title: question.slice(0, 60) + (question.length > 60 ? '…' : '') } : {}),
    })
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
    // "hi", "thanks", "who are you?" → fixed friendly reply, no search, no LLM call.
    const smallTalk = detectSmallTalk(question);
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

    const searchQuery = history.length ? (await chat(buildRewriteMessages(history, question))) || question : question;
    const { chunks, topSimilarity } = await retrieve(searchQuery);
    const lowConfidence = chunks.length === 0 || topSimilarity < env.RAG_MIN_SIMILARITY;

    let answer = '';
    if (lowConfidence) {
      answer = notSureMessage(detectLang(question));
      send('token', { t: answer });
    } else {
      for await (const t of chatStream(buildAnswerMessages(history, question, chunks), abort.signal)) {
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
      await db.insert(schema.unansweredQuestions).values({ messageId: userMsg!.id, query: question, topScore: topSimilarity });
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
