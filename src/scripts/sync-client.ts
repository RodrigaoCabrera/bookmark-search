// Browser-only. Drives the "Sync" buttons through /api/sync.
import type { WebRun } from '../sync/web-runner.ts';

const POLL_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function initSync(): void {
  const root = document.querySelector<HTMLElement>('#sync')!;
  const status = root.querySelector<HTMLOutputElement>('#sync-status')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[data-source]')];
  const labelOf = (source: string) => buttons.find((b) => b.dataset['source'] === source)?.dataset['label'] ?? source;

  const setBusy = (source: string | null) => {
    for (const b of buttons) {
      b.disabled = source !== null;
      b.setAttribute('aria-busy', String(b.dataset['source'] === source));
    }
  };

  /** Status text plus an optional inline action (a link or a button). */
  const say = (text: string, action?: HTMLElement) => status.replaceChildren(text, ...(action ? [action] : []));

  const fetchRuns = async (): Promise<WebRun[]> => ((await (await fetch('/api/sync')).json()) as { runs: WebRun[] }).runs;

  async function waitFor(source: string): Promise<WebRun | null> {
    for (;;) {
      await sleep(POLL_MS);
      const run = (await fetchRuns()).find((r) => r.source === source);
      if (!run || !run.running) return run ?? null;
    }
  }

  function report(run: WebRun) {
    const label = labelOf(run.source);
    if (run.exitCode === 0 && run.login) return void start(run.source, false); // logged in: sync right away
    if (run.exitCode === 0) {
      const n = run.newCount ?? 0;
      if (n === 0) return say(`${label}: already up to date.`);
      const reload = Object.assign(document.createElement('a'), { href: location.href, textContent: 'Show' });
      return say(`${label}: ${n} new.`, reload);
    }
    if (run.exitCode === 2) {
      const login = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Log in' });
      login.addEventListener('click', () => void start(run.source, true));
      return say(`${label}: the session expired.`, login);
    }
    if (run.exitCode === 3) return say('Another sync is already running (from the terminal).');
    const partial = run.newCount ? ` Imported ${run.newCount} before the error.` : '';
    say(`${label}: sync failed${run.error ? ` (${run.error})` : ''}.${partial}`);
  }

  async function follow(source: string, login: boolean) {
    setBusy(source);
    say(login
      ? `A browser window opened: log in to ${labelOf(source)}. It closes by itself when done.`
      : `Syncing ${labelOf(source)}…`);
    try {
      const run = await waitFor(source);
      setBusy(null);
      if (run) report(run);
    } catch {
      setBusy(null);
      say('Lost the connection to the server.');
    }
  }

  async function start(source: string, login: boolean) {
    const res = await fetch(`/api/sync?source=${encodeURIComponent(source)}${login ? '&login=1' : ''}`, { method: 'POST' })
      .catch(() => null);
    if (res?.status === 409) return say('A sync is already in progress.');
    if (res?.status !== 202) return say('Could not start the sync.');
    await follow(source, login);
  }

  root.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-source]');
    if (button) void start(button.dataset['source']!, false);
  });

  // A run started before this page loaded (another tab, a reload) keeps showing its progress.
  void fetchRuns().then((runs) => {
    const running = runs.find((r) => r.running);
    if (running) void follow(running.source, running.login);
  }).catch(() => {});
}
