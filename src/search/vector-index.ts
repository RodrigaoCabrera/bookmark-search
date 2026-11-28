import type { PostRepository } from '../db/post-repository.ts';
import type { Filters } from '../domain/post.ts';
import { toPredicate, type FilterableMeta } from './filters.ts';

type Meta = FilterableMeta & { id: string };

/**
 * In-memory matrix of the current model's vectors for live posts. Brute-force dot product:
 * ponytail: fine up to ~50k posts (~200 MB); switch to sqlite-vec beyond that.
 */
export function createVectorIndex(repo: PostRepository, model: string) {
  let matrix: Float32Array | null = null;
  let metas: Meta[] = [];
  let dim = 0;
  let version: number | null = null;

  const load = () => {
    const rows = repo.loadVectors(model);
    // Copy each BLOB before viewing it as Float32: a Buffer's byteOffset may not be 4-aligned.
    const vectors = rows.map((r) => new Float32Array(Uint8Array.from(r.embedding).buffer));
    dim = vectors[0]?.length ?? 0;
    matrix = new Float32Array(vectors.length * dim);
    vectors.forEach((v, i) => matrix!.set(v, i * dim));
    metas = rows.map(({ id, source, authorHandle, mediaType }) => ({ id, source, authorHandle, mediaType }));
    version = repo.dataVersion();
  };

  const index = {
    /** Reloads when another connection (the sync) wrote since the last load. */
    refreshIfStale(): void {
      if (matrix === null || repo.dataVersion() !== version) load();
    },
    /** For writes made through this same connection, which do not change data_version. */
    invalidate(): void {
      matrix = null;
    },
    query(vector: Float32Array, filters: Filters, topN: number, minCosine: number): { id: string; score: number }[] {
      index.refreshIfStale();
      if (vector.length !== dim) return [];
      const keep = toPredicate(filters);
      const hits: { id: string; score: number }[] = [];
      metas.forEach((meta, i) => {
        if (!keep(meta)) return;
        let score = 0;
        for (let d = 0, base = i * dim; d < dim; d++) score += vector[d]! * matrix![base + d]!;
        if (score >= minCosine) hits.push({ id: meta.id, score });
      });
      return hits.sort((a, b) => b.score - a.score).slice(0, topN);
    },
  };
  return index;
}

export type VectorIndex = ReturnType<typeof createVectorIndex>;
