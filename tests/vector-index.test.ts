import { describe, expect, it } from 'vitest';
import { createVectorIndex } from '../src/search/vector-index.ts';
import { makePost, newRepo } from './helpers.ts';

const setup = () => {
  const repo = newRepo();
  repo.insert(makePost('AAAAA', { mediaType: 'image' }));
  repo.insert(makePost('BBBBB', { mediaType: 'video' }));
  repo.insert(makePost('CCCCC', { mediaType: 'image' }));
  repo.setEmbedding('instagram:AAAAA', new Float32Array([1, 0]), 'm');
  repo.setEmbedding('instagram:BBBBB', new Float32Array([0.8, 0.6]), 'm');
  repo.setEmbedding('instagram:CCCCC', new Float32Array([0, 1]), 'm');
  return { repo, index: createVectorIndex(repo, 'm') };
};

describe('vector index', () => {
  it('ranks by cosine, applies the threshold and filters', () => {
    const { index } = setup();
    const q = new Float32Array([1, 0]);
    expect(index.query(q, {}, 10, 0.5).map((h) => h.id)).toEqual(['instagram:AAAAA', 'instagram:BBBBB']);
    expect(index.query(q, { type: 'video' }, 10, 0.5).map((h) => h.id)).toEqual(['instagram:BBBBB']);
    expect(index.query(q, {}, 1, -1)).toHaveLength(1);
    expect(index.query(new Float32Array([1, 0, 0]), {}, 10, 0)).toEqual([]);
  });

  it('reads unaligned buffers like aligned ones', () => {
    const { repo } = setup();
    const shifted = repo.loadVectors('m').map((r) => {
      const big = Buffer.alloc(r.embedding.length + 1);
      r.embedding.copy(big, 1);
      return { ...r, embedding: big.subarray(1) }; // byteOffset 1
    });
    const fake = { ...repo, loadVectors: () => shifted };
    const a = createVectorIndex(repo, 'm').query(new Float32Array([0.6, 0.8]), {}, 10, -1);
    const b = createVectorIndex(fake, 'm').query(new Float32Array([0.6, 0.8]), {}, 10, -1);
    expect(b).toEqual(a);
  });

  it('reloads after invalidate()', () => {
    const { repo, index } = setup();
    const q = new Float32Array([1, 0]);
    expect(index.query(q, {}, 10, 0.5)).toHaveLength(2);
    repo.softDelete('instagram:AAAAA');
    index.invalidate();
    expect(index.query(q, {}, 10, 0.5).map((h) => h.id)).toEqual(['instagram:BBBBB']);
  });

  it('works with an empty database', () => {
    expect(createVectorIndex(newRepo(), 'm').query(new Float32Array([1, 0]), {}, 10, 0)).toEqual([]);
  });
});
