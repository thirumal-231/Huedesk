import { createApp } from './app.js';
import { env } from './config.js';
import { migrate } from './db/migrate.js';
import { startIngestWorker } from './ingest/worker.js';
import { ensureBucket } from './lib/storage.js';

await migrate();
// Storage is only needed for document uploads, so a missing store shouldn't stop chat or sign-in.
await ensureBucket().catch((err) => console.warn(`[storage] not reachable, uploads will fail: ${err.message}`));
startIngestWorker();

createApp().listen(env.PORT, () => {
  console.log(`[huedesk] API on http://localhost:${env.PORT}  (chat model ${env.CHAT_MODEL}, embeddings ${env.EMBED_MODEL})`);
});
