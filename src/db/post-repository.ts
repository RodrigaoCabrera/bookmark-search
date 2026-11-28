import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { Filters, MediaType, Post, PostDraft, SearchResultDto, SourceName } from '../domain/post.ts';
import { toSqlWhere } from '../search/filters.ts';
import type { Db } from './client.ts';
import { posts, syncState } from './schema.ts';

export type SyncState = typeof syncState.$inferSelect;
export type EmbeddingInput = Pick<typeof posts.$inferSelect, 'id' | 'authorHandle' | 'authorName' | 'text' | 'altText'>;
export type StoredVector = {
  id: string; source: SourceName; authorHandle: string; mediaType: MediaType; embedding: Buffer;
};
export type Facets = {
  sources: SourceName[];
  types: MediaType[];
  authors: { handle: string; name: string | null; count: number }[];
};

/** Excerpt for results that did not come from FTS (browse, semantic-only). */
const PLAIN_EXCERPT_CHARS = 150;

const notDeleted = isNull(posts.deletedAt);
const needsEmbedding = (model: string) =>
  or(isNull(posts.embedding), isNull(posts.embeddingModel), ne(posts.embeddingModel, model));

const dtoColumns = {
  id: posts.id,
  url: posts.url,
  authorHandle: posts.authorHandle,
  authorName: posts.authorName,
  mediaType: posts.mediaType,
  thumbnailPath: posts.thumbnailPath,
  excerpt: sql<string>`substr(${posts.text}, 1, ${PLAIN_EXCERPT_CHARS})`,
};

const ftsAuthor = (handle: string, name: string | null | undefined): string => `${handle} ${name ?? ''}`.trim();

/**
 * The only place with SQL. Every method is synchronous so the sync can call them
 * inside a better-sqlite3 transaction (which rejects functions returning promises).
 */
export function createPostRepository(db: Db) {
  const client = db.$client;

  const insertFts = (id: string, text: string, altText: string, author: string) =>
    db.run(sql`INSERT INTO posts_fts (post_id, text, alt_text, author) VALUES (${id}, ${text}, ${altText}, ${author})`);
  const deleteFts = (id: string) => db.run(sql`DELETE FROM posts_fts WHERE post_id = ${id}`);

  const repo = {
    /** Runs fn in one transaction and returns its result. Nested calls become savepoints. */
    transaction<T>(fn: () => T): T {
      return client.transaction(fn)();
    },

    /** saved_order of the post, deleted ones included; null means "not known". */
    savedOrderOf(source: SourceName, externalId: string): number | null {
      const row = db.select({ savedOrder: posts.savedOrder }).from(posts)
        .where(and(eq(posts.source, source), eq(posts.externalId, externalId))).get();
      return row?.savedOrder ?? null;
    },

    needsThumbnail(source: SourceName, externalId: string): boolean {
      const row = db.select({ id: posts.id }).from(posts)
        .where(and(eq(posts.source, source), eq(posts.externalId, externalId), notDeleted, isNull(posts.thumbnailPath)))
        .get();
      return row !== undefined;
    },

    insert(post: Post): void {
      repo.transaction(() => {
        db.insert(posts).values({
          id: post.id,
          source: post.source,
          externalId: post.externalId,
          url: post.url,
          authorHandle: post.author.handle,
          authorName: post.author.name ?? null,
          text: post.text,
          altText: post.altText,
          mediaType: post.mediaType,
          thumbnailUrl: post.thumbnailUrl,
          thumbnailPath: null,
          publishedAt: post.publishedAt,
          savedOrder: post.savedOrder,
          importedAt: post.importedAt,
          deletedAt: post.deletedAt,
          rawJson: JSON.stringify(post.raw),
          adapterVersion: post.adapterVersion,
        }).run();
        if (post.deletedAt === null) insertFts(post.id, post.text, post.altText, ftsAuthor(post.author.handle, post.author.name));
      });
    },

    setThumbnail(id: string, path: string, url: string): void {
      db.update(posts).set({ thumbnailPath: path, thumbnailUrl: url }).where(eq(posts.id, id)).run();
    },

    softDelete(id: string): { found: boolean; thumbnailPath: string | null } {
      return repo.transaction(() => {
        const row = db.select({ thumbnailPath: posts.thumbnailPath }).from(posts)
          .where(and(eq(posts.id, id), notDeleted)).get();
        if (!row) return { found: false, thumbnailPath: null };
        db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, id)).run();
        deleteFts(id);
        return { found: true, thumbnailPath: row.thumbnailPath };
      });
    },

    /** ftsQuery must come from search/query.ts. The excerpt carries \u0002/\u0003 markers, not HTML. */
    searchKeyword(ftsQuery: string, filters: Filters, limit: number): SearchResultDto[] {
      const where = toSqlWhere(filters);
      // No table alias: toSqlWhere emits columns qualified as "posts".
      return db.all<SearchResultDto>(sql`
        SELECT posts.id, posts.url, posts.author_handle AS authorHandle, posts.author_name AS authorName,
               posts.media_type AS mediaType, posts.thumbnail_path AS thumbnailPath,
               snippet(posts_fts, -1, char(2), char(3), '…', 12) AS excerpt
        FROM posts_fts JOIN ${posts} ON posts.id = posts_fts.post_id
        WHERE posts_fts MATCH ${ftsQuery} AND posts.deleted_at IS NULL ${where ? sql`AND ${where}` : sql``}
        ORDER BY rank LIMIT ${limit}`);
    },

    browse(filters: Filters, offset: number, limit: number): SearchResultDto[] {
      return db.select(dtoColumns).from(posts).where(and(notDeleted, toSqlWhere(filters)))
        .orderBy(desc(posts.savedOrder), desc(posts.importedAt)).limit(limit).offset(offset).all();
    },

    /** Non-deleted posts with these ids, in no particular order. */
    getByIds(ids: readonly string[]): SearchResultDto[] {
      if (ids.length === 0) return [];
      return db.select(dtoColumns).from(posts).where(and(notDeleted, inArray(posts.id, [...ids]))).all();
    },

    facets(): Facets {
      const sources = db.selectDistinct({ v: posts.source }).from(posts).where(notDeleted).orderBy(asc(posts.source)).all();
      const types = db.selectDistinct({ v: posts.mediaType }).from(posts).where(notDeleted).orderBy(asc(posts.mediaType)).all();
      const authors = db.select({ handle: posts.authorHandle, name: sql<string | null>`max(${posts.authorName})`, count: sql<number>`count(*)` })
        .from(posts).where(notDeleted).groupBy(posts.authorHandle)
        .orderBy(desc(sql`count(*)`), asc(posts.authorHandle)).all();
      return { sources: sources.map((r) => r.v), types: types.map((r) => r.v), authors };
    },

    /** Non-deleted posts with no vector or a vector from another model. */
    pendingEmbeddings(model: string, limit: number): EmbeddingInput[] {
      return db.select({
        id: posts.id, authorHandle: posts.authorHandle, authorName: posts.authorName, text: posts.text, altText: posts.altText,
      }).from(posts)
        .where(and(notDeleted, needsEmbedding(model)))
        .orderBy(asc(posts.id)).limit(limit).all();
    },

    pendingEmbeddingCount(model: string): number {
      return db.select({ n: sql<number>`count(*)` }).from(posts).where(and(notDeleted, needsEmbedding(model))).get()?.n ?? 0;
    },

    setEmbedding(id: string, vector: Float32Array, model: string): void {
      const buf = Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength);
      db.update(posts).set({ embedding: buf, embeddingModel: model }).where(eq(posts.id, id)).run();
    },

    loadVectors(model: string): StoredVector[] {
      return db.select({
        id: posts.id, source: posts.source, authorHandle: posts.authorHandle, mediaType: posts.mediaType,
        embedding: sql<Buffer>`${posts.embedding}`,
      }).from(posts).where(and(notDeleted, eq(posts.embeddingModel, model), sql`${posts.embedding} IS NOT NULL`)).all();
    },

    getSyncState(source: SourceName): SyncState | null {
      return db.select().from(syncState).where(eq(syncState.source, source)).get() ?? null;
    },

    saveSyncState(state: SyncState): void {
      const { source: _source, ...rest } = state;
      db.insert(syncState).values(state).onConflictDoUpdate({ target: syncState.source, set: rest }).run();
    },

    /** Keyset pagination: better-sqlite3 forbids writes while an iterator is open on the connection. */
    iterateRaw(source: SourceName, belowVersion: number, afterId: string, limit: number): { id: string; rawJson: string }[] {
      return db.select({ id: posts.id, rawJson: posts.rawJson }).from(posts)
        .where(and(eq(posts.source, source), lt(posts.adapterVersion, belowVersion), gt(posts.id, afterId)))
        .orderBy(asc(posts.id)).limit(limit).all();
    },

    /** Re-applies the adapter output. Keeps saved_order, imported_at, deleted_at and thumbnail_path. */
    updateFromDraft(id: string, draft: PostDraft, adapterVersion: number): void {
      repo.transaction(() => {
        const old = db.select({
          authorHandle: posts.authorHandle, authorName: posts.authorName, text: posts.text, altText: posts.altText, deletedAt: posts.deletedAt,
        }).from(posts).where(eq(posts.id, id)).get();
        if (!old) return;
        const authorName = draft.author.name ?? null;
        const embeddedTextChanged = old.authorHandle !== draft.author.handle || old.authorName !== authorName
          || old.text !== draft.text || old.altText !== draft.altText;
        db.update(posts).set({
          url: draft.url,
          authorHandle: draft.author.handle,
          authorName,
          text: draft.text,
          altText: draft.altText,
          mediaType: draft.mediaType,
          thumbnailUrl: draft.thumbnailUrl,
          publishedAt: draft.publishedAt,
          rawJson: JSON.stringify(draft.raw),
          adapterVersion,
          ...(embeddedTextChanged ? { embedding: null, embeddingModel: null } : {}),
        }).where(eq(posts.id, id)).run();
        // A deleted post must not come back into search.
        if (old.deletedAt === null) {
          deleteFts(id);
          insertFts(id, draft.text, draft.altText, ftsAuthor(draft.author.handle, authorName));
        }
      });
    },

    /** Changes when another connection writes; used to reload the in-memory vector index. */
    dataVersion(): number {
      return client.pragma('data_version', { simple: true }) as number;
    },
  };
  return repo;
}

export type PostRepository = ReturnType<typeof createPostRepository>;
