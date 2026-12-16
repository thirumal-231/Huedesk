import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { clerkMiddleware, requireAdmin, requireUser } from './auth/clerk.js';
import { env } from './config.js';
import { adminConversationsRouter } from './routes/admin/conversations.js';
import { documentsRouter } from './routes/admin/documents.js';
import { chatRouter } from './routes/chat.js';
import { clerkWebhookRouter } from './routes/webhooks/clerk.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: env.WEB_ORIGIN }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // raw body for signature verification, so it goes before express.json()
  app.use('/api/webhooks/clerk', clerkWebhookRouter);

  app.use(express.json({ limit: '1mb' }));
  app.use(clerkMiddleware());

  app.get('/api/me', requireUser, (req, res) => res.json(req.user));
  app.use('/api', requireUser, chatRouter);
  app.use('/api/admin/documents', requireUser, requireAdmin, documentsRouter);
  app.use('/api/admin', requireUser, requireAdmin, adminConversationsRouter);

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    if (res.headersSent) return res.end();
    const status = err?.code === 'LIMIT_FILE_SIZE' ? 413 : err?.status ?? 500;
    res.status(status).json({ error: status === 500 ? 'Internal error' : err.message });
  };
  app.use(onError);
  return app;
}
