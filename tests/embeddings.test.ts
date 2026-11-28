import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBED_BATCH, EMBED_MODEL } from '../src/config.ts';
import { createDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { toPostId } from '../src/domain/post.ts';
import { embed, embeddingText, embedPending, OllamaUnavailableError, warm } from '../src/embeddings/ollama.ts';

afterEach(() => vi.restoreAllMocks());

const okResponse = (n: number) =>
  new Response(JSON.stringify({ embeddings: Array.from({ length: n }, () => [3, 4]) }), { status: 200 });

const seed = (count: number) => {
  const repo = createPostRepository(createDb(':memory:'));
  for (let i = 0; i < count; i++) {
    const externalId = `POST${String(i).padStart(4, '0')}`;
    repo.insert({
      source: 'instagram', externalId, id: toPostId('instagram', externalId), url: 'u', author: { handle: 'a' },
      text: 't', altText: '', mediaType: 'image', thumbnailUrl: null, publishedAt: null, raw: {},
      thumbnailPath: null, savedOrder: i, importedAt: new Date(), deletedAt: null, adapterVersion: 1,
    });
  }
  return repo;
};

describe('embed', () => {
  it('returns L2-normalized vectors and sends keep_alive', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(okResponse(1));
    const [v] = await embed(['hola']);
    expect([...v!].map((x) => x.toFixed(2))).toEqual(['0.60', '0.80']);
    const body = JSON.parse(String(spy.mock.calls[0]![1]!.body));
    expect(body).toMatchObject({ model: EMBED_MODEL, input: ['hola'], keep_alive: '1h' });
  });

  it('without a signal, a network error becomes OllamaUnavailableError', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(embed(['x'])).rejects.toBeInstanceOf(OllamaUnavailableError);
  });

  it('with an already aborted signal, rethrows the AbortError as is', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => { init!.signal!.throwIfAborted(); return okResponse(1); });
    const controller = new AbortController();
    controller.abort();
    await expect(embed(['x'], { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('a non-2xx status or a wrong payload is OllamaUnavailableError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('no', { status: 500 }));
    await expect(embed(['x'])).rejects.toBeInstanceOf(OllamaUnavailableError);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(okResponse(2));
    await expect(embed(['x'])).rejects.toBeInstanceOf(OllamaUnavailableError);
  });

  it('warm keeps a single load in flight, with the long timeout', async () => {
    let release!: (r: Response) => void;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise((r) => { release = r; }));
    warm();
    warm();
    expect(spy).toHaveBeenCalledTimes(1);
    release(okResponse(1));
    await vi.waitFor(() => { warm(); expect(spy).toHaveBeenCalledTimes(2); });
  });

  it('warm swallows errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('down'));
    expect(() => warm()).not.toThrow();
  });
});

describe('embedPending', () => {
  it('processes in batches and marks embedding_model', async () => {
    const repo = seed(EMBED_BATCH + 5);
    const fn = vi.fn(async (texts: string[]) => texts.map(() => new Float32Array([1, 0])));
    expect(await embedPending(repo, fn)).toEqual({ done: EMBED_BATCH + 5, pending: 0 });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0]![0]).toHaveLength(EMBED_BATCH);
    expect(repo.loadVectors(EMBED_MODEL)).toHaveLength(EMBED_BATCH + 5);
  });

  it('returns the pending count without throwing when Ollama fails', async () => {
    const repo = seed(3);
    const fn = vi.fn(async () => { throw new OllamaUnavailableError('down'); });
    expect(await embedPending(repo, fn)).toEqual({ done: 0, pending: 3, error: 'down' });
  });

  it('rethrows unexpected errors', async () => {
    const repo = seed(1);
    await expect(embedPending(repo, async () => { throw new TypeError('bug'); })).rejects.toThrow(TypeError);
  });
});

describe('embeddingText', () => {
  it('includes author, caption and alt text', () => {
    expect(embeddingText({ authorHandle: 'midu', authorName: 'Miguel', text: 'caption', altText: 'May be an image of text' }))
      .toBe('midu Miguel\ncaption\nMay be an image of text');
  });
});
