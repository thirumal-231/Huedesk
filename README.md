# HueDesk: Novac Color Ideas VR support

Store staff sign in, describe a problem (Link, USB, Meta account…) and get step-by-step answers drawn from documents that admins upload. Phase 1 is chat. Media, human handoff and voice come next (see the roadmap in the plan).

```
web/     React + Vite + Tailwind + Clerk   (chat at /, admin at /admin)
server/  Express + Postgres/pgvector + Ollama + RustFS (S3-compatible storage)
```

## Run it locally

1. **Infrastructure**: start Docker Desktop, then:
   ```bash
   docker compose up -d postgres storage
   ```
2. **Models** (Ollama runs natively on a Mac):
   ```bash
   ollama pull bge-m3
   ollama pull qwen3:8b
   ```
   Any chat model works; set `CHAT_MODEL` in `server/.env`. If you change the embedding model, `EMBED_DIM` and `vector(1024)` in the migration must match.
3. **Clerk**: create an application at dashboard.clerk.com (enable Phone number sign-in for store staff). Put the keys in `server/.env` (`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) and `web/.env` (`VITE_CLERK_PUBLISHABLE_KEY`).
4. **Start**:
   ```bash
   npm install
   npm run dev
   ```
   The API runs on :4000 and applies migrations at start. The web app runs on http://localhost:5173.
5. **Make yourself admin**: sign in once, then:
   ```bash
   npm run make-admin --workspace server -- you@example.com
   ```
6. Open `/admin`, upload a troubleshooting PDF or DOCX, wait for **ready**, then ask about it at `/`.

Optional: a Clerk webhook (`POST /api/webhooks/clerk`, events `user.*`, secret in `CLERK_WEBHOOK_SIGNING_SECRET`) keeps names, phones and roles in sync. Without it, users are created on their first request.

## How answers are made
1. A follow-up question is rewritten into a standalone query.
2. Hybrid search runs: pgvector cosine (top 20) plus Postgres full-text (top 20), merged with reciprocal-rank fusion, and the top `RAG_TOP_K` are kept.
3. If the best similarity is below `RAG_MIN_SIMILARITY`, the bot says it isn't sure, logs the question under *Admin → Conversations → Unanswered*, and offers **Talk to support**.
4. Otherwise the model answers only from those passages, in numbered steps with `[n]` citations, in the user's language (English, Hindi, Hinglish). The answer streams over SSE.

Uploaded files live in object storage (RustFS locally, S3 or R2 in production). Postgres holds only metadata, chunks and vectors. Ingestion uses the `documents` table as its queue (`FOR UPDATE SKIP LOCKED`), so it survives restarts.

## Tests
```bash
npm test
```
```bash
npm run typecheck
```
