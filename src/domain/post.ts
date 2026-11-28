export type SourceName = 'instagram' | 'linkedin';
export type MediaType = 'image' | 'video' | 'carousel' | 'text';

export type PostDraft = {
  source: SourceName;
  externalId: string;
  url: string;
  author: { handle: string; name?: string };
  text: string;
  altText: string;
  mediaType: MediaType;
  thumbnailUrl: string | null;
  publishedAt: Date | null;
  raw: unknown;
};

export type Post = PostDraft & {
  id: string;
  thumbnailPath: string | null;
  savedOrder: number;
  importedAt: Date;
  deletedAt: Date | null;
  adapterVersion: number;
};

export type Filters = { source?: SourceName; author?: string; type?: MediaType };

export type SearchResultDto = {
  id: string;
  url: string;
  authorHandle: string;
  authorName: string | null;
  mediaType: MediaType;
  thumbnailPath: string | null;
  /** Raw text; contains \u0002/\u0003 markers when matched by keyword. */
  excerpt: string;
  /** Absent when browsing (empty q). */
  origin?: 'keyword' | 'semantic' | 'both';
};

export type SearchResponse =
  | { ok: true; data: { results: SearchResultDto[]; semanticAvailable?: boolean; hasMore?: boolean } }
  | { ok: false; error: string };

export const toPostId = (source: SourceName, externalId: string): string => `${source}:${externalId}`;
