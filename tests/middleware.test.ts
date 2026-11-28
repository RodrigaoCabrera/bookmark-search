import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/embeddings/ollama.ts', () => ({ warm: vi.fn() }));
const { warm } = await import('../src/embeddings/ollama.ts');
const { onRequest } = await import('../src/middleware.ts');

const call = async (host: string) => {
  const next = vi.fn(async () => new Response('ok'));
  const res = await onRequest({ request: new Request('http://x/', { headers: { host } }) } as never, next);
  return { res: res as Response, next };
};

describe('middleware', () => {
  it('rejects a foreign Host with 403 without calling next', async () => {
    const { res, next } = await call('evil.example:4321');
    expect(res.status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('lets 127.0.0.1 and localhost through and warms once', async () => {
    expect((await call('127.0.0.1:4321')).next).toHaveBeenCalled();
    expect((await call('localhost:4321')).next).toHaveBeenCalled();
    expect(warm).toHaveBeenCalledTimes(1);
  });
});
