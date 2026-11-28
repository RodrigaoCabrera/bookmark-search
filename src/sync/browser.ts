import type { BrowserContext, Response } from 'playwright';
import { PAGE_PAUSE_MS, RESPONSE_WAIT_MS } from '../config.ts';
import type { PostRepository } from '../db/post-repository.ts';
import { FeedError, SessionError, TransientFeedError, type Source } from '../sources/source.ts';
import { downloadThumbnail } from './thumbnail.ts';
import { closeRun, createRunContext, downloadPending, processItems, type SyncSummary } from './run.ts';

export type RunSyncOptions = {
  source: Source;
  username: string;
  context: BrowserContext;
  repo: PostRepository;
  limit: number | null;
  full: boolean;
};

const SCROLL_EVERY_MS = 3000;
const RETRY_WAIT_MS = [10000, 30000, 60000] as const; // one per retry of a page the server failed
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const randomPause = () => PAGE_PAUSE_MS[0] + Math.random() * (PAGE_PAUSE_MS[1] - PAGE_PAUSE_MS[0]);

/**
 * Walks the saved feed from the top. Verified by hand (CUJs 1, 3, 4): needs a real Chromium.
 * Never throws for a failed run: the error comes back with the counts so the caller can still embed.
 */
export async function runSync(opts: RunSyncOptions): Promise<{ summary: SyncSummary; error?: unknown }> {
  const { source, context, repo } = opts;
  const ctx = createRunContext({
    repo, source, full: opts.full, limit: opts.limit,
    download: (url, src, externalId) => downloadThumbnail(context.request, url, src, externalId),
  });
  const page = context.pages()[0] ?? (await context.newPage());

  // Registered before goto so the first page of the feed is not missed.
  const queue: Response[] = [];
  let wake: (() => void) | null = null;
  // Headers of the grid's own last feed request, reused when the run requests pages itself (see below).
  // They include the CSRF token, so they stay in memory and are never logged or written.
  // Assigned in the listener, so TS cannot see it change: the cast keeps it from narrowing to null.
  let gridHeaders = null as Promise<Record<string, string> | null> | null;
  let fetching = false; // true once the run requests pages itself
  page.on('response', (res) => {
    if (!source.isSavedResponse(res.url(), res.headers()['content-type'] ?? '')) return;
    queue.push(res);
    wake?.();
    if (!fetching) {
      gridHeaders = res.request().allHeaders().then(
        (h) => Object.fromEntries(Object.entries(h).filter(([k]) => k.startsWith('x-') || k === 'accept' || k === 'csrf-token')),
        () => null,
      );
    }
  });

  const scroll = async () => {
    const { width, height } = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, 5000);
  };

  // Step 2: the Instagram grid stops requesting after 128 pages even with more_available: true,
  // while the server still serves the next page. From then on the run requests each next
  // page itself, from inside the page with the grid's headers; the response arrives through
  // the same listener and goes through extractItems/processItems like any other.
  const requestNext = async (url: string, headers: Record<string, string>) => {
    await page.evaluate(async ({ url, headers }) => {
      await fetch(url, { headers, credentials: 'include' }).then((r) => r.text()).catch(() => {});
    }, { url, headers });
  };

  // Waits for the next feed response; while the grid drives, scrolls again every few seconds.
  const waitForResponse = async (): Promise<Response | null> => {
    const deadline = Date.now() + RESPONSE_WAIT_MS;
    while (queue.length === 0) {
      const left = deadline - Date.now();
      if (left <= 0) return null;
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, Math.min(left, SCROLL_EVERY_MS));
      });
      wake = null;
      if (!fetching && queue.length === 0 && Date.now() < deadline) await scroll();
    }
    return queue.shift()!;
  };

  let nextUrl: string | null = null;
  const nextResponse = async (): Promise<Response> => {
    const res = await waitForResponse();
    if (res) return res;
    const headers = await gridHeaders;
    if (!fetching && nextUrl && headers) {
      fetching = true;
      console.warn('the saved grid stopped requesting pages; requesting the rest directly');
      await requestNext(nextUrl, headers);
      const direct = await waitForResponse();
      if (direct) return direct;
    }
    throw new FeedError(`no saved-feed response within ${RESPONSE_WAIT_MS} ms`);
  };

  try {
    await page.goto(source.savedUrl(opts.username));
    if (source.isLoginRedirect(page.url())) throw new SessionError(`session expired: run \`npm run sync -- ${source.name} --login\``);

    let retries = 0;
    for (;;) {
      const res = await nextResponse();
      if (!res.ok()) throw new FeedError(`saved-feed response status ${res.status()}`);
      let json: unknown;
      try {
        json = JSON.parse(await res.text()); // step 0: plain JSON, no prefix
      } catch (err) {
        throw new FeedError(`unreadable saved-feed response: ${(err as Error).message}`);
      }
      let feedPage: { items: unknown[]; hasMore: boolean };
      try {
        feedPage = source.extractItems(json);
      } catch (err) {
        // The run requests the failed page again itself, and keeps requesting pages from then on.
        const headers = await gridHeaders;
        if (!(err instanceof TransientFeedError) || !headers || retries >= RETRY_WAIT_MS.length) throw err;
        console.warn(`${err.message}; retrying in ${RETRY_WAIT_MS[retries]! / 1000} s`);
        fetching = true;
        await sleep(RETRY_WAIT_MS[retries++]!);
        await requestNext(res.url(), headers);
        continue;
      }
      retries = 0;
      const { items, hasMore } = feedPage;
      const { stop, pendingThumbnails } = repo.transaction(() => processItems(items, ctx));
      await downloadPending(pendingThumbnails, ctx);

      if (stop) { closeRun(ctx, stop); break; }
      if (!hasMore) { closeRun(ctx, 'end-of-feed'); break; }
      if (source.isLoginRedirect(page.url())) throw new SessionError('session expired during the run');

      nextUrl = source.nextPageUrl(json, res.url());
      await sleep(randomPause());
      if (fetching) {
        const headers = await gridHeaders;
        if (!nextUrl || !headers) throw new FeedError('the feed has more pages but there is no next cursor or headers');
        await requestNext(nextUrl, headers);
      } else {
        await scroll();
      }
    }
  } catch (err) {
    closeRun(ctx, 'error', err);
    return { summary: ctx.counts, error: err };
  } finally {
    if (ctx.failures.length > 0) console.warn(`adapter failures: ${ctx.failures.join(', ')}`);
  }
  return { summary: ctx.counts };
}
