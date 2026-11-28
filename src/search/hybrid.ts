import { BROWSE_PAGE, EMBED_MODEL, FTS_TOP_N, MIN_COSINE, RESULT_LIMIT, RRF_K, VECTOR_TOP_N } from '../config.ts';
import { getDb } from '../db/client.ts';
import { createPostRepository, type PostRepository } from '../db/post-repository.ts';
import type { Filters, SearchResponse, SearchResultDto } from '../domain/post.ts';
import { embed as ollamaEmbed, OllamaUnavailableError, warm as ollamaWarm } from '../embeddings/ollama.ts';
import { toFtsQuery } from './query.ts';
import { createVectorIndex, type VectorIndex } from './vector-index.ts';

export type SearchData = Extract<SearchResponse, { ok: true }>['data'];
export type SearchParams = { q: string; filters: Filters; offset?: number; signal?: AbortSignal };

/** Reciprocal Rank Fusion: each list adds 1/(k + rank) to the ids it contains. Best first. */
export function fuse(lists: readonly (readonly string[])[], k: number): string[] {
  const scores = new Map<string, number>();
  for (const list of lists) list.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1)));
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** warm reloads the model in the background after a search could not get an embedding in time. */
type Deps = { repo: PostRepository; embed: typeof ollamaEmbed; index: VectorIndex; warm?: () => void };

export function createSearch({ repo, embed, index, warm }: Deps) {
  /** Semantic hit ids, or null when Ollama is unavailable. Caller aborts propagate. */
  const semantic = async (q: string, filters: Filters, signal?: AbortSignal): Promise<string[] | null> => {
    try {
      const [vector] = await embed([q], signal ? { signal } : {});
      return index.query(vector!, filters, VECTOR_TOP_N, MIN_COSINE).map((h) => h.id);
    } catch (err) {
      if (err instanceof OllamaUnavailableError) {
        warm?.(); // the model was probably unloaded; the next search finds it loaded
        return null;
      }
      throw err;
    }
  };

  return async function search({ q, filters, offset = 0, signal }: SearchParams): Promise<SearchData> {
    const query = q.trim();
    if (query === '') {
      const rows = repo.browse(filters, offset, BROWSE_PAGE + 1);
      return { results: rows.slice(0, BROWSE_PAGE), hasMore: rows.length > BROWSE_PAGE };
    }

    const fts = toFtsQuery(query);
    const keyword = fts ? repo.searchKeyword(fts, filters, FTS_TOP_N) : [];
    const semanticIds = await semantic(query, filters, signal);

    const keywordIds = keyword.map((r) => r.id);
    const ids = fuse([keywordIds, semanticIds ?? []], RRF_K).slice(0, RESULT_LIMIT);
    const byKeyword = new Map(keyword.map((r) => [r.id, r]));
    const inSemantic = new Set(semanticIds);
    const plain = new Map(repo.getByIds(ids.filter((id) => !byKeyword.has(id))).map((r) => [r.id, r]));

    // Keyword rows carry the FTS snippet; semantic-only rows the first 150 characters of the text.
    const results = ids.flatMap((id): SearchResultDto[] => {
      const row = byKeyword.get(id) ?? plain.get(id);
      if (!row) return []; // deleted between the two reads
      const origin = byKeyword.has(id) ? (inSemantic.has(id) ? 'both' : 'keyword') : 'semantic';
      return [{ ...row, origin }];
    });
    return { results, semanticAvailable: semanticIds !== null };
  };
}

export type SearchServices = { search: ReturnType<typeof createSearch>; index: VectorIndex; repo: PostRepository };

const holder = globalThis as typeof globalThis & { __bookmarkSearch?: SearchServices };

/** Built on first use and kept on globalThis: importing this module opens no database. */
export function getSearchServices(): SearchServices {
  if (!holder.__bookmarkSearch) {
    const repo = createPostRepository(getDb());
    const index = createVectorIndex(repo, EMBED_MODEL);
    holder.__bookmarkSearch = { repo, index, search: createSearch({ repo, embed: ollamaEmbed, index, warm: ollamaWarm }) };
  }
  return holder.__bookmarkSearch;
}
