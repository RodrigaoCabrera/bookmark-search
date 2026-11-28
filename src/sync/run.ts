import type { PostRepository, SyncState } from '../db/post-repository.ts';
import { toPostId } from '../domain/post.ts';
import { AdaptError, type Source } from '../sources/source.ts';

export type StopReason = 'watermark' | 'end-of-feed' | 'limit' | 'error';

export type SyncSummary = {
  new: number;
  known: number;
  adaptFailures: number;
  thumbnailFailures: number;
  embedPending: number;
  stop: StopReason | null;
};

export type PendingThumbnail = { id: string; externalId: string; url: string };

/** Saves the image under MEDIA_DIR; returns the path relative to it, or null on failure. */
export type DownloadThumbnail = (url: string, source: Source, externalId: string) => Promise<string | null>;

export type RunContext = {
  repo: PostRepository;
  source: Source;
  full: boolean;
  limit: number | null;
  runStartMs: number;
  download: DownloadThumbnail;
  /** sync_state as it was when the run started. */
  previous: SyncState | null;
  firstSeenId: string | null;
  newCount: number;
  prevSavedOrder: number | null;
  counts: SyncSummary;
  /** externalId (or '?') of each item the adapter rejected, for the summary. */
  failures: string[];
};

export type RunOptions = Pick<RunContext, 'repo' | 'source' | 'full' | 'limit' | 'download'> & { runStartMs?: number };

export function createRunContext(opts: RunOptions): RunContext {
  return {
    ...opts,
    runStartMs: opts.runStartMs ?? Date.now(),
    previous: opts.repo.getSyncState(opts.source.name),
    firstSeenId: null,
    newCount: 0,
    prevSavedOrder: null,
    counts: { new: 0, known: 0, adaptFailures: 0, thumbnailFailures: 0, embedPending: 0, stop: null },
    failures: [],
  };
}

const recordFailure = (ctx: RunContext, err: unknown, externalId?: string): void => {
  if (!(err instanceof AdaptError)) throw err;
  ctx.counts.adaptFailures++;
  ctx.failures.push(err.externalId ?? externalId ?? '?');
};

/** Thumbnail URL of a known item, read from this response. Null when it has none or fails to adapt. */
function thumbnailUrlOf(ctx: RunContext, item: unknown): string | null {
  try {
    return ctx.source.adapt(item).thumbnailUrl;
  } catch {
    return null;
  }
}

/**
 * Sync phase of one feed page. Must run inside repo.transaction and must never await:
 * better-sqlite3 rejects transaction functions that return a promise.
 * Mutates ctx (the run state), which is owned by this run only.
 */
export function processItems(
  items: readonly unknown[],
  ctx: RunContext,
): { stop: 'watermark' | 'limit' | null; pendingThumbnails: PendingThumbnail[] } {
  const { repo, source } = ctx;
  const pending: PendingThumbnail[] = [];

  for (const item of items) {
    let externalId: string;
    try {
      externalId = source.externalIdOf(item);
    } catch (err) {
      recordFailure(ctx, err);
      continue;
    }
    ctx.firstSeenId ??= externalId;

    if (!ctx.full && ctx.previous?.backfillComplete && externalId === ctx.previous.watermarkExternalId) {
      return { stop: 'watermark', pendingThumbnails: pending };
    }

    const id = toPostId(source.name, externalId);
    const knownOrder = repo.savedOrderOf(source.name, externalId);
    if (knownOrder !== null) {
      ctx.counts.known++;
      ctx.prevSavedOrder = knownOrder;
      if (repo.needsThumbnail(source.name, externalId)) {
        const url = thumbnailUrlOf(ctx, item);
        if (url) pending.push({ id, externalId, url });
      }
      continue;
    }

    let draft;
    try {
      draft = source.adapt(item);
    } catch (err) {
      recordFailure(ctx, err, externalId);
      continue; // prevSavedOrder unchanged
    }

    const savedOrder = ctx.prevSavedOrder === null ? ctx.runStartMs : ctx.prevSavedOrder - 1;
    ctx.prevSavedOrder = savedOrder;
    repo.insert({
      ...draft,
      id,
      thumbnailPath: null,
      savedOrder,
      importedAt: new Date(),
      deletedAt: null,
      adapterVersion: source.adapterVersion,
    });
    ctx.newCount++;
    ctx.counts.new++;
    if (draft.thumbnailUrl) pending.push({ id, externalId, url: draft.thumbnailUrl });

    if (ctx.limit !== null && ctx.newCount >= ctx.limit) return { stop: 'limit', pendingThumbnails: pending };
  }
  return { stop: null, pendingThumbnails: pending };
}

/** Async phase, outside the transaction. A failed download leaves the post without a thumbnail. */
export async function downloadPending(pending: readonly PendingThumbnail[], ctx: RunContext): Promise<void> {
  for (const p of pending) {
    const path = await ctx.download(p.url, ctx.source, p.externalId);
    if (path) ctx.repo.setThumbnail(p.id, path, p.url);
    else ctx.counts.thumbnailFailures++;
  }
}

/** The watermark only moves when the run saw everything between the top and the old watermark. */
export function closeRun(ctx: RunContext, outcome: StopReason, error?: unknown): void {
  const prev = ctx.previous;
  const complete = outcome === 'watermark' || outcome === 'end-of-feed';
  ctx.counts.stop = outcome;
  ctx.repo.saveSyncState({
    source: ctx.source.name,
    watermarkExternalId: complete ? (ctx.firstSeenId ?? prev?.watermarkExternalId ?? null) : (prev?.watermarkExternalId ?? null),
    backfillComplete: outcome === 'end-of-feed' || (prev?.backfillComplete ?? false),
    lastRunAt: new Date(),
    lastStatus: complete ? 'ok' : outcome,
    lastError: error === undefined ? null : error instanceof Error ? error.message : String(error),
  });
}
