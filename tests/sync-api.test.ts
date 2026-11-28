import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/sync/web-runner.ts', async (load) => ({
  ...(await load<typeof import('../src/sync/web-runner.ts')>()),
  startSync: vi.fn(() => true),
}));
const { startSync, parseNewCount } = await import('../src/sync/web-runner.ts');
const { POST } = await import('../src/pages/api/sync.ts');

const post = async (query: string, origin: string | null = 'http://127.0.0.1:4321') => {
  const url = new URL(`http://127.0.0.1:4321/api/sync?${query}`);
  const request = new Request(url, { method: 'POST', headers: origin ? { origin } : {} });
  return (await POST({ request, url } as never)) as Response;
};

describe('POST /api/sync', () => {
  it('rejects a cross-site or missing Origin without starting a run', async () => {
    expect((await post('source=instagram', 'https://evil.example')).status).toBe(403);
    expect((await post('source=instagram', null)).status).toBe(403);
    expect(startSync).not.toHaveBeenCalled();
  });

  it('rejects an unknown source', async () => {
    expect((await post('source=toString')).status).toBe(400);
    expect((await post('source=twitter')).status).toBe(400);
  });

  it('starts a run (login only with login=1)', async () => {
    expect((await post('source=linkedin')).status).toBe(202);
    expect(startSync).toHaveBeenLastCalledWith('linkedin', false);
    await post('source=instagram&login=1');
    expect(startSync).toHaveBeenLastCalledWith('instagram', true);
  });
});

describe('parseNewCount', () => {
  it('reads new= from the summary line, null when absent', () => {
    expect(parseNewCount('warn\nstop=watermark new=12 known=3 adaptFailures=0\n')).toBe(12);
    expect(parseNewCount('session expired')).toBeNull();
  });
});
