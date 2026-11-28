import { spawn } from 'node:child_process';
import type { SourceName } from '../domain/post.ts';

/** One sync started from the web UI. Exit codes come from scripts/sync.ts: 2 = session expired, 3 = another sync holds the lock. */
export type WebRun = {
  source: SourceName;
  login: boolean;
  running: boolean;
  exitCode: number | null;
  newCount: number | null;
  error: string | null;
};

const OUTPUT_TAIL = 4000;

const holder = globalThis as typeof globalThis & { __bookmarkSyncRuns?: Map<SourceName, WebRun> };
const runs = (holder.__bookmarkSyncRuns ??= new Map<SourceName, WebRun>());

/** `new=N` from the summary line scripts/sync.ts prints, or null if it never got that far. */
export function parseNewCount(stdout: string): number | null {
  const match = /^stop=\S+ new=(\d+)/m.exec(stdout);
  return match ? Number(match[1]) : null;
}

const lastLine = (text: string): string | null => text.trim().split(/\r?\n/).at(-1) || null;

export const listRuns = (): WebRun[] => [...runs.values()];

/**
 * Runs `scripts/sync.ts` in a child process, the same code as `npm run sync`, so the lock,
 * the session handling and the embedding step stay in one place. Returns false if a run is in progress.
 */
export function startSync(source: SourceName, login: boolean): boolean {
  if (listRuns().some((r) => r.running)) return false;
  runs.set(source, { source, login, running: true, exitCode: null, newCount: null, error: null });

  const args = ['--import', 'tsx', 'scripts/sync.ts', source, ...(login ? ['--login'] : [])];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout = (stdout + chunk).slice(-OUTPUT_TAIL); });
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-OUTPUT_TAIL); });

  let done = false;
  const finish = (exitCode: number, error: string | null) => {
    if (done) return;
    done = true;
    runs.set(source, { source, login, running: false, exitCode, newCount: parseNewCount(stdout), error });
  };
  child.on('error', (err) => finish(1, err.message));
  child.on('close', (code) => finish(code ?? 1, code === 0 ? null : lastLine(stderr)));
  return true;
}
