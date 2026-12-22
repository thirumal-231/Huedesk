import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db, pool, schema } from '../../db/index.js';

export const adminConversationsRouter = Router();

adminConversationsRouter.get('/conversations', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT c.id, c.title, c.status, c.created_at, c.updated_at, c.deleted_at,
           u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
           count(m.id)::int AS message_count,
           count(m.id) FILTER (WHERE m.feedback = 'up')::int   AS thumbs_up,
           count(m.id) FILTER (WHERE m.feedback = 'down')::int AS thumbs_down,
           count(m.id) FILTER (WHERE m.low_confidence)::int    AS low_confidence
    FROM conversations c
    JOIN users u ON u.id = c.user_id
    LEFT JOIN messages m ON m.conversation_id = c.id
    GROUP BY c.id, u.id
    ORDER BY c.updated_at DESC
    LIMIT 200`);
  res.json(rows);
});

adminConversationsRouter.get('/conversations/:id/messages', async (req, res) => {
  const rows = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, req.params.id))
    .orderBy(asc(schema.messages.createdAt));
  res.json(rows);
});

adminConversationsRouter.get('/unanswered', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT q.id, q.query, q.top_score, q.created_at, m.conversation_id
    FROM unanswered_questions q JOIN messages m ON m.id = q.message_id
    WHERE NOT q.resolved
    ORDER BY q.created_at DESC
    LIMIT 200`);
  res.json(rows);
});

adminConversationsRouter.post('/unanswered/:id/resolve', async (req, res) => {
  await db
    .update(schema.unansweredQuestions)
    .set({ resolved: true })
    .where(eq(schema.unansweredQuestions.id, req.params.id));
  res.status(204).end();
});
