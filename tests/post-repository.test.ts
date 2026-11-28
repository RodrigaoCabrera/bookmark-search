import { beforeEach, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/client.ts';
import { createPostRepository, type PostRepository } from '../src/db/post-repository.ts';
import { toPostId, type Post, type PostDraft } from '../src/domain/post.ts';

const draft = (externalId: string, over: Partial<PostDraft> = {}): PostDraft => ({
  source: 'instagram', externalId, url: `https://www.instagram.com/p/${externalId}/`,
  author: { handle: 'midu.dev', name: 'Miguel' }, text: 'Una librería de calendario para React',
  altText: '', mediaType: 'image', thumbnailUrl: 'https://cdn/x.jpg', publishedAt: new Date(1_700_000_000_000),
  raw: { media: { code: externalId } }, ...over,
});

const post = (externalId: string, savedOrder: number, over: Partial<PostDraft> = {}): Post => ({
  ...draft(externalId, over), id: toPostId('instagram', externalId), thumbnailPath: null, savedOrder,
  importedAt: new Date(2_000_000_000_000), deletedAt: null, adapterVersion: 1,
});

let repo: PostRepository;
beforeEach(() => { repo = createPostRepository(createDb(':memory:')); });

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe('PostRepository', () => {
  it('makes an inserted post searchable by FTS, with sentinel markers', () => {
    repo.insert(post('AAAAA', 10));
    const [hit] = repo.searchKeyword('"calendario"', {}, 10);
    expect(hit).toMatchObject({ id: 'instagram:AAAAA', authorHandle: 'midu.dev', mediaType: 'image' });
    expect(hit?.excerpt).toContain('\u0002calendario\u0003');
  });

  it('matches accented text with an unaccented query (remove_diacritics)', () => {
    repo.insert(post('AAAAA', 10));
    expect(ids(repo.searchKeyword('"libreria"', {}, 10))).toEqual(['instagram:AAAAA']);
  });

  it('searches the author column too and applies filters', () => {
    repo.insert(post('AAAAA', 10));
    repo.insert(post('BBBBB', 9, { mediaType: 'video', author: { handle: 'otro' } }));
    expect(ids(repo.searchKeyword('"miguel"', {}, 10))).toEqual(['instagram:AAAAA']);
    expect(ids(repo.searchKeyword('"react"', { type: 'video' }, 10))).toEqual(['instagram:BBBBB']);
    expect(ids(repo.searchKeyword('"react"', { author: 'midu.dev', source: 'instagram' }, 10))).toEqual(['instagram:AAAAA']);
  });

  it('softDelete removes the post from search but keeps it known', () => {
    repo.insert(post('AAAAA', 10));
    repo.setThumbnail('instagram:AAAAA', 'instagram_AAAAA.jpg', 'https://cdn/y.jpg');
    expect(repo.softDelete('instagram:AAAAA')).toEqual({ found: true, thumbnailPath: 'instagram_AAAAA.jpg' });
    expect(repo.searchKeyword('"calendario"', {}, 10)).toEqual([]);
    expect(repo.browse({}, 0, 10)).toEqual([]);
    expect(repo.savedOrderOf('instagram', 'AAAAA')).toBe(10);
    expect(repo.needsThumbnail('instagram', 'AAAAA')).toBe(false);
  });

  it('a second softDelete, or one on an unknown id, returns found: false and writes nothing', () => {
    repo.insert(post('AAAAA', 10));
    repo.softDelete('instagram:AAAAA');
    const before = repo.getByIds(['instagram:AAAAA']);
    expect(repo.softDelete('instagram:AAAAA')).toEqual({ found: false, thumbnailPath: null });
    expect(repo.softDelete('instagram:NOPE0')).toEqual({ found: false, thumbnailPath: null });
    expect(repo.getByIds(['instagram:AAAAA'])).toEqual(before);
    expect(repo.savedOrderOf('instagram', 'NOPE0')).toBeNull();
  });

  it('savedOrderOf returns null for an unknown post', () => {
    expect(repo.savedOrderOf('instagram', 'NOPE0')).toBeNull();
  });

  it('needsThumbnail is true only for live posts without a thumbnail', () => {
    repo.insert(post('AAAAA', 10));
    expect(repo.needsThumbnail('instagram', 'AAAAA')).toBe(true);
    repo.setThumbnail('instagram:AAAAA', 'a.jpg', 'u');
    expect(repo.needsThumbnail('instagram', 'AAAAA')).toBe(false);
    expect(repo.needsThumbnail('instagram', 'NOPE0')).toBe(false);
  });

  it('updateFromDraft on a deleted post does not put it back in posts_fts', () => {
    repo.insert(post('AAAAA', 10));
    repo.softDelete('instagram:AAAAA');
    repo.updateFromDraft('instagram:AAAAA', draft('AAAAA', { text: 'dashboard nuevo' }), 2);
    expect(repo.searchKeyword('"dashboard"', {}, 10)).toEqual([]);
    expect(repo.iterateRaw('instagram', 2, '', 10)).toEqual([]);
  });

  it('updateFromDraft reindexes, keeps run fields and clears the embedding only if the text changed', () => {
    repo.insert(post('AAAAA', 10));
    repo.setEmbedding('instagram:AAAAA', new Float32Array([1, 0]), 'm');
    repo.updateFromDraft('instagram:AAAAA', draft('AAAAA'), 2);
    expect(repo.pendingEmbeddings('m', 10)).toEqual([]);
    repo.updateFromDraft('instagram:AAAAA', draft('AAAAA', { text: 'dashboard nuevo' }), 3);
    expect(ids(repo.pendingEmbeddings('m', 10))).toEqual(['instagram:AAAAA']);
    expect(ids(repo.searchKeyword('"dashboard"', {}, 10))).toEqual(['instagram:AAAAA']);
    expect(repo.searchKeyword('"calendario"', {}, 10)).toEqual([]);
    expect(repo.savedOrderOf('instagram', 'AAAAA')).toBe(10);
    repo.updateFromDraft('instagram:NOPE0', draft('NOPE0'), 3);
    expect(repo.savedOrderOf('instagram', 'NOPE0')).toBeNull();
  });

  it('pendingEmbeddings returns missing and other-model vectors, never deleted posts', () => {
    repo.insert(post('AAAAA', 10));
    repo.insert(post('BBBBB', 9));
    repo.insert(post('CCCCC', 8));
    repo.insert(post('DDDDD', 7));
    repo.setEmbedding('instagram:BBBBB', new Float32Array([1, 0]), 'old');
    repo.setEmbedding('instagram:CCCCC', new Float32Array([1, 0]), 'm');
    repo.softDelete('instagram:DDDDD');
    expect(ids(repo.pendingEmbeddings('m', 10))).toEqual(['instagram:AAAAA', 'instagram:BBBBB']);
  });

  it('round-trips vectors through loadVectors, skipping deleted posts', () => {
    repo.insert(post('AAAAA', 10));
    repo.insert(post('BBBBB', 9));
    repo.setEmbedding('instagram:AAAAA', new Float32Array([0.6, 0.8]), 'm');
    repo.setEmbedding('instagram:BBBBB', new Float32Array([1, 0]), 'm');
    repo.softDelete('instagram:BBBBB');
    const vectors = repo.loadVectors('m');
    expect(vectors).toHaveLength(1);
    const copy = new Uint8Array(vectors[0]!.embedding).buffer;
    expect([...new Float32Array(copy)].map((x) => x.toFixed(2))).toEqual(['0.60', '0.80']);
  });

  it('browses by saved_order desc with offset, and getByIds skips deleted posts', () => {
    repo.insert(post('AAAAA', 1));
    repo.insert(post('BBBBB', 3));
    repo.insert(post('CCCCC', 2));
    expect(repo.browse({}, 0, 2).map((r) => r.id)).toEqual(['instagram:BBBBB', 'instagram:CCCCC']);
    expect(repo.browse({}, 2, 2).map((r) => r.id)).toEqual(['instagram:AAAAA']);
    repo.softDelete('instagram:CCCCC');
    expect(ids(repo.getByIds(['instagram:AAAAA', 'instagram:CCCCC']))).toEqual(['instagram:AAAAA']);
    expect(repo.getByIds([])).toEqual([]);
  });

  it('facets list live sources, types and authors by count', () => {
    repo.insert(post('AAAAA', 3));
    repo.insert(post('BBBBB', 2, { mediaType: 'video' }));
    repo.insert(post('CCCCC', 1, { author: { handle: 'zeta' } }));
    expect(repo.facets()).toEqual({
      sources: ['instagram'], types: ['image', 'video'],
      authors: [{ handle: 'midu.dev', name: 'Miguel', count: 2 }, { handle: 'zeta', name: null, count: 1 }],
    });
  });

  it('upserts sync state', () => {
    expect(repo.getSyncState('instagram')).toBeNull();
    const state = {
      source: 'instagram' as const, watermarkExternalId: null, backfillComplete: false,
      lastRunAt: new Date(1000), lastStatus: 'error' as const, lastError: 'timeout',
    };
    repo.saveSyncState(state);
    repo.saveSyncState({ ...state, watermarkExternalId: 'AAAAA', backfillComplete: true, lastStatus: 'ok', lastError: null });
    expect(repo.getSyncState('instagram')).toMatchObject({ watermarkExternalId: 'AAAAA', backfillComplete: true, lastStatus: 'ok' });
  });

  it('iterateRaw pages by id below a version, and transaction rolls back on error', () => {
    repo.insert(post('AAAAA', 3));
    repo.insert(post('BBBBB', 2));
    expect(repo.iterateRaw('instagram', 2, '', 1).map((r) => r.id)).toEqual(['instagram:AAAAA']);
    expect(repo.iterateRaw('instagram', 2, 'instagram:AAAAA', 1).map((r) => r.id)).toEqual(['instagram:BBBBB']);
    expect(() => repo.transaction(() => { repo.insert(post('CCCCC', 1)); throw new Error('boom'); })).toThrow('boom');
    expect(repo.savedOrderOf('instagram', 'CCCCC')).toBeNull();
  });

  it('dataVersion returns a number', () => {
    expect(typeof repo.dataVersion()).toBe('number');
  });
});
