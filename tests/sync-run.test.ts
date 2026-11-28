import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/client.ts';
import { createPostRepository, type PostRepository } from '../src/db/post-repository.ts';
import { instagram } from '../src/sources/instagram/index.ts';
import {
  closeRun, createRunContext, downloadPending, processItems, type DownloadThumbnail, type RunContext, type StopReason,
} from '../src/sync/run.ts';

const base = JSON.parse(readFileSync(new URL('./fixtures/instagram/image.json', import.meta.url), 'utf8'));
const item = (code: string): unknown => ({ media: { ...base.media, code } });
const code = (n: number) => `CODE${String(n).padStart(4, '0')}`;
const codes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => code(from + i));

let repo: PostRepository;
let download: ReturnType<typeof vi.fn<DownloadThumbnail>>;
beforeEach(() => {
  repo = createPostRepository(createDb(':memory:'));
  download = vi.fn<DownloadThumbnail>(async (_url, _src, externalId) => `instagram_${externalId}.jpg`);
});

let clock = 1_000_000;
const ctxFor = (opts: { limit?: number; full?: boolean } = {}): RunContext =>
  createRunContext({ repo, source: instagram, full: opts.full ?? false, limit: opts.limit ?? null, download, runStartMs: (clock += 1_000_000) });

/** Simulates browser.ts over a feed split into pages; `failAfterPage` emulates a timeout. */
async function run(feed: string[][], opts: { limit?: number; full?: boolean; failAfterPage?: number } = {}): Promise<StopReason> {
  const ctx = ctxFor(opts);
  for (const [i, page] of feed.entries()) {
    if (opts.failAfterPage !== undefined && i >= opts.failAfterPage) { closeRun(ctx, 'error', new Error('timeout')); return 'error'; }
    const { stop, pendingThumbnails } = repo.transaction(() => processItems(page.map(item), ctx));
    await downloadPending(pendingThumbnails, ctx);
    if (stop) { closeRun(ctx, stop); return stop; }
  }
  closeRun(ctx, 'end-of-feed');
  return 'end-of-feed';
}

const order = () => repo.browse({}, 0, 1000).map((r) => r.id.replace('instagram:', ''));
const pages = (list: string[], size = 3) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

describe('sync run', () => {
  const feed = codes(1, 9); // three pages, newest first

  it('(a)(b) imports with a limit, then completes the backfill, keeping the feed order', async () => {
    expect(await run(pages(feed), { limit: 4 })).toBe('limit');
    expect(order()).toEqual(feed.slice(0, 4));
    expect(repo.getSyncState('instagram')).toMatchObject({ watermarkExternalId: null, backfillComplete: false, lastStatus: 'limit' });

    expect(await run(pages(feed))).toBe('end-of-feed');
    expect(order()).toEqual(feed);
    expect(repo.getSyncState('instagram')).toMatchObject({ watermarkExternalId: code(1), backfillComplete: true, lastStatus: 'ok' });
  });

  it('(c) imports only new posts on top and stops at the watermark', async () => {
    await run(pages(feed));
    const newer = [code(101), code(102)];
    expect(await run(pages([...newer, ...feed]))).toBe('watermark');
    expect(order()).toEqual([...newer, ...feed]);
    expect(repo.getSyncState('instagram')?.watermarkExternalId).toBe(code(101));
    expect(download).toHaveBeenCalledTimes(11);
  });

  it('(d) an interrupted run followed by a retry gives the same total and order', async () => {
    await run(pages(feed));
    const newer = codes(101, 106);
    expect(await run(pages([...newer, ...feed]), { failAfterPage: 1 })).toBe('error');
    expect(repo.getSyncState('instagram')?.watermarkExternalId).toBe(code(1));
    expect(await run(pages([...newer, ...feed]))).toBe('watermark');
    expect(order()).toEqual([...newer, ...feed]);
  });

  it('(e) a deleted post is not re-imported and its thumbnail is not downloaded again', async () => {
    await run(pages(feed));
    repo.softDelete(`instagram:${code(5)}`);
    download.mockClear();
    await run(pages(feed), { full: true });
    expect(order()).not.toContain(code(5));
    expect(repo.savedOrderOf('instagram', code(5))).not.toBeNull();
    expect(download).not.toHaveBeenCalled();
  });

  it('(f) an AdaptError counts as a failure; the next new item gets runStartMs', () => {
    const bad = { media: { ...base.media, code: 'BADTYPE01', media_type: 99 } };
    const ctx = ctxFor();
    repo.transaction(() => processItems([bad, item(code(1)), { media: {} }], ctx));
    expect(ctx.counts).toMatchObject({ adaptFailures: 2, new: 1 });
    expect(ctx.failures).toEqual(['BADTYPE01', '?']);
    expect(repo.savedOrderOf('instagram', code(1))).toBe(ctx.runStartMs);
  });

  it('(j) with limit 4 and a page of 12 new items, downloads exactly 4 thumbnails', async () => {
    expect(await run([codes(1, 12)], { limit: 4 })).toBe('limit');
    expect(download).toHaveBeenCalledTimes(4);
  });

  it('(k) a live known post without thumbnail is pending; a deleted one is not', async () => {
    download.mockResolvedValue(null);
    await run(pages(feed));
    repo.softDelete(`instagram:${code(2)}`);
    const ctx = ctxFor({ full: true });
    const { pendingThumbnails } = repo.transaction(() => processItems([item(code(1)), item(code(2))], ctx));
    expect(pendingThumbnails.map((p) => p.externalId)).toEqual([code(1)]);
    expect(ctx.counts.known).toBe(2);
  });

  it('(g) --full imports a post left below the watermark, between its neighbours', async () => {
    const withGap = feed.filter((c) => c !== code(5));
    await run(pages(withGap));
    expect(await run(pages(feed))).toBe('watermark');
    expect(order()).not.toContain(code(5));
    expect(await run(pages(feed), { full: true })).toBe('end-of-feed');
    expect(order()).toEqual(feed);
  });

  it('(h) an error leaves the watermark and backfill_complete untouched', async () => {
    await run(pages(feed));
    const ctx = ctxFor();
    repo.transaction(() => processItems([item(code(200))], ctx));
    closeRun(ctx, 'error', new Error('boom'));
    expect(repo.getSyncState('instagram')).toMatchObject({
      watermarkExternalId: code(1), backfillComplete: true, lastStatus: 'error', lastError: 'boom',
    });
  });

  it('(i) processItems is synchronous', () => {
    const ctx = ctxFor();
    const result = repo.transaction(() => processItems([item(code(1))], ctx));
    expect(result).not.toBeInstanceOf(Promise);
    expect(result.stop).toBeNull();
  });

  it('counts failed thumbnail downloads and leaves the post without one', async () => {
    download.mockResolvedValue(null);
    const ctx = ctxFor();
    const { pendingThumbnails } = repo.transaction(() => processItems([item(code(1))], ctx));
    await downloadPending(pendingThumbnails, ctx);
    expect(ctx.counts.thumbnailFailures).toBe(1);
    expect(repo.needsThumbnail('instagram', code(1))).toBe(true);
  });

  it('rethrows unexpected errors from processItems', () => {
    const ctx = ctxFor();
    const broken = { ...instagram, adapt: () => { throw new TypeError('bug'); } };
    expect(() => processItems([item(code(1))], { ...ctx, source: broken })).toThrow(TypeError);
  });
});
