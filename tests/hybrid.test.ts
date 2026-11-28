import { describe, expect, it, vi } from 'vitest';
import { BROWSE_PAGE, EMBED_MODEL } from '../src/config.ts';
import { OllamaUnavailableError, type embed as ollamaEmbed } from '../src/embeddings/ollama.ts';
import { createSearch, fuse } from '../src/search/hybrid.ts';
import { createVectorIndex } from '../src/search/vector-index.ts';
import { makePost, newRepo } from './helpers.ts';

describe('fuse', () => {
  it('ranks ids present in both lists first, then by rank', () => {
    // b and d tie (both rank 2); ties keep first-seen order.
    expect(fuse([['a', 'b', 'c'], ['c', 'd']], 60)).toEqual(['c', 'a', 'b', 'd']);
    expect(fuse([['a'], []], 60)).toEqual(['a']);
    expect(fuse([[], []], 60)).toEqual([]);
  });
});

const setup = () => {
  const repo = newRepo();
  repo.insert(makePost('KEYWD', { text: 'Una librería de calendario', savedOrder: 3 }));
  repo.insert(makePost('BOTHH', { text: 'Calendario y agenda en React', savedOrder: 2 }));
  repo.insert(makePost('SEMAN', { text: '😀'.repeat(200), savedOrder: 1 }));
  repo.insert(makePost('XSS01', { text: '<img src=x onerror=alert(1)> <script>alert(1)</script> calendario', savedOrder: 0 }));
  repo.setEmbedding('instagram:BOTHH', new Float32Array([1, 0]), EMBED_MODEL);
  repo.setEmbedding('instagram:SEMAN', new Float32Array([0.9, Math.sqrt(1 - 0.81)]), EMBED_MODEL);
  repo.setEmbedding('instagram:KEYWD', new Float32Array([0, 1]), EMBED_MODEL);
  const embed = vi.fn<typeof ollamaEmbed>(async () => [new Float32Array([1, 0])]);
  const warm = vi.fn();
  const search = createSearch({ repo, embed, warm, index: createVectorIndex(repo, EMBED_MODEL) });
  return { repo, embed, warm, search };
};

describe('hybrid search', () => {
  it('fuses keyword and semantic hits and marks the origin', async () => {
    const { search } = setup();
    const { results, semanticAvailable } = await search({ q: 'calendario', filters: {} });
    expect(semanticAvailable).toBe(true);
    const origin = Object.fromEntries(results.map((r) => [r.id.slice(10), r.origin]));
    expect(origin).toEqual({ BOTHH: 'both', KEYWD: 'keyword', XSS01: 'keyword', SEMAN: 'semantic' });
    expect(results[0]!.id).toBe('instagram:BOTHH');
  });

  it('uses the snippet for keyword hits and 150 whole characters otherwise', async () => {
    const { search } = setup();
    const { results } = await search({ q: 'calendario', filters: {} });
    const byId = new Map(results.map((r) => [r.id, r]));
    expect(byId.get('instagram:KEYWD')!.excerpt).toContain('\u0002calendario\u0003');
    expect(byId.get('instagram:SEMAN')!.excerpt).toBe('😀'.repeat(150));
  });

  it('returns captions with HTML as raw text with sentinels', async () => {
    const { search } = setup();
    const { results } = await search({ q: 'calendario', filters: {} });
    const xss = results.find((r) => r.id === 'instagram:XSS01')!;
    expect(xss.excerpt).toContain('<img src=x onerror=alert(1)>');
    expect(xss.excerpt).toContain('<script>');
    expect(xss.excerpt).toContain('\u0002calendario\u0003');
  });

  it('falls back to keyword results when Ollama is unavailable, and re-warms the model', async () => {
    const { search, embed, warm } = setup();
    embed.mockRejectedValueOnce(new OllamaUnavailableError('down'));
    const { results, semanticAvailable } = await search({ q: 'calendario', filters: {} });
    expect(semanticAvailable).toBe(false);
    expect(results.every((r) => r.origin === 'keyword')).toBe(true);
    expect(warm).toHaveBeenCalledTimes(1);
    await search({ q: 'calendario', filters: {} });
    expect(warm).toHaveBeenCalledTimes(1); // a successful search does not warm
  });

  it('propagates a caller abort', async () => {
    const { search, embed } = setup();
    embed.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    await expect(search({ q: 'calendario', filters: {} })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('runs only the semantic part when the query has only stopwords', async () => {
    const { search } = setup();
    const { results } = await search({ q: 'para el', filters: {} });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.origin === 'semantic')).toBe(true);
  });

  it('browses with an empty query, by saved order, with hasMore', async () => {
    const { repo, search, embed } = setup();
    const page = await search({ q: '  ', filters: {} });
    expect(page.results.map((r) => r.id.slice(10))).toEqual(['KEYWD', 'BOTHH', 'SEMAN', 'XSS01']);
    expect(page.hasMore).toBe(false);
    expect(page.results[0]!.origin).toBeUndefined();
    expect(embed).not.toHaveBeenCalled();
    for (let i = 0; i < BROWSE_PAGE; i++) repo.insert(makePost(`MORE${String(i).padStart(3, '0')}`, { savedOrder: -1 - i }));
    expect((await search({ q: '', filters: {} })).hasMore).toBe(true);
    expect((await search({ q: '', filters: {}, offset: BROWSE_PAGE })).results).toHaveLength(4);
  });
});
