// Drizzle table definitions mirroring src/db/migrations/*.sql.
// The SQL files are the source of truth (they hold the pgvector/tsvector bits);
// keep these in step when you add a migration.
import {
  pgTable, uuid, text, integer, timestamp, jsonb, boolean, real, vector,
} from 'drizzle-orm/pg-core';

export type Source = { chunkId: string; documentId: string; title: string; heading: string | null; score: number };
/** A photo attached to a message. `key` is its path in object storage (only the API can read it). */
export type Attachment = { key: string; mime: string; size: number; description: string | null };

export const stores = pgTable('stores', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  city: text('city'),
  state: text('state'),
  contact: text('contact'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  clerkUserId: text('clerk_user_id').notNull().unique(),
  name: text('name'),
  email: text('email'),
  phone: text('phone'),
  storeId: uuid('store_id').references(() => stores.id),
  role: text('role', { enum: ['staff', 'admin'] }).notNull().default('staff'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  fileKey: text('file_key').notNull(),
  fileName: text('file_name').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  status: text('status', { enum: ['queued', 'processing', 'ready', 'failed'] }).notNull().default('queued'),
  error: text('error'),
  chunkCount: integer('chunk_count').notNull().default(0),
  uploadedBy: uuid('uploaded_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const chunks = pgTable('chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  ordinal: integer('ordinal').notNull(),
  heading: text('heading'),
  content: text('content').notNull(),
  tokenCount: integer('token_count').notNull(),
  embedding: vector('embedding', { dimensions: 1024 }).notNull(),
  // tsv is a generated column; it's read only through raw SQL in rag/retrieve.ts
});

export const conversations = pgTable('conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('New conversation'),
  status: text('status', { enum: ['bot', 'escalated', 'resolved'] }).notNull().default('bot'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // set when the owner deletes the chat; hidden from them, still visible to admins
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['user', 'assistant', 'agent', 'system'] }).notNull(),
  content: text('content').notNull(),
  sources: jsonb('sources').$type<Source[]>().notNull().default([]),
  attachments: jsonb('attachments').$type<Attachment[]>().notNull().default([]),
  lowConfidence: boolean('low_confidence').notNull().default(false),
  feedback: text('feedback', { enum: ['up', 'down'] }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const unansweredQuestions = pgTable('unanswered_questions', {
  id: uuid('id').primaryKey().defaultRandom(),
  messageId: uuid('message_id').notNull().references(() => messages.id, { onDelete: 'cascade' }),
  query: text('query').notNull(),
  topScore: real('top_score'),
  resolved: boolean('resolved').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Message = typeof messages.$inferSelect;
