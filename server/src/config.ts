import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string(),

  CLERK_SECRET_KEY: z.string().optional(),
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_WEBHOOK_SIGNING_SECRET: z.string().optional(),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default(''),
  S3_SECRET_KEY: z.string().default(''),
  S3_BUCKET: z.string().default('huedesk'),

  OLLAMA_URL: z.string().default('http://localhost:11434'),
  CHAT_MODEL: z.string().default('qwen3:8b'),
  EMBED_MODEL: z.string().default('bge-m3'),
  VISION_MODEL: z.string().default('qwen3-vl:8b'), // reads photos staff attach in chat
  EMBED_DIM: z.coerce.number().default(1024),

  RAG_TOP_K: z.coerce.number().default(6),
  RAG_MIN_SIMILARITY: z.coerce.number().default(0.5),
  CHUNK_MAX_TOKENS: z.coerce.number().default(600),
  CHUNK_OVERLAP_TOKENS: z.coerce.number().default(100),
});

export const env = schema.parse(process.env);
