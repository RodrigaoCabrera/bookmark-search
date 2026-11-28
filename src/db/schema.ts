import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { MediaType, SourceName } from '../domain/post.ts';

export const posts = sqliteTable(
  'posts',
  {
    id: text('id').primaryKey(),
    source: text('source').$type<SourceName>().notNull(),
    externalId: text('external_id').notNull(),
    url: text('url').notNull(),
    authorHandle: text('author_handle').notNull(),
    authorName: text('author_name'),
    text: text('text').notNull(),
    altText: text('alt_text').notNull(),
    mediaType: text('media_type').$type<MediaType>().notNull(),
    thumbnailUrl: text('thumbnail_url'),
    thumbnailPath: text('thumbnail_path'),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    savedOrder: integer('saved_order').notNull(),
    importedAt: integer('imported_at', { mode: 'timestamp_ms' }).notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    rawJson: text('raw_json').notNull(),
    adapterVersion: integer('adapter_version').notNull(),
    embedding: blob('embedding', { mode: 'buffer' }),
    embeddingModel: text('embedding_model'),
  },
  (t) => [
    index('posts_saved_order_idx').on(t.savedOrder),
    index('posts_author_handle_idx').on(t.authorHandle),
    index('posts_media_type_idx').on(t.mediaType),
  ],
);

export const syncState = sqliteTable('sync_state', {
  source: text('source').$type<SourceName>().primaryKey(),
  watermarkExternalId: text('watermark_external_id'),
  backfillComplete: integer('backfill_complete', { mode: 'boolean' }).notNull().default(false),
  lastRunAt: integer('last_run_at', { mode: 'timestamp_ms' }),
  lastStatus: text('last_status').$type<'ok' | 'limit' | 'error'>(),
  lastError: text('last_error'),
});
