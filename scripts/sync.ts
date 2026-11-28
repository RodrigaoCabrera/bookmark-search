import { chromium } from 'playwright';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BROWSER_CHANNEL, DATA_DIR, HEADLESS, LOCK_PATH, SESSION_DIR } from '../src/config.ts';
import { getDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { embedPending } from '../src/embeddings/ollama.ts';
import { getSource } from '../src/sources/registry.ts';
import { SessionError } from '../src/sources/source.ts';
import { runSync } from '../src/sync/browser.ts';

const USAGE = 'usage: npm run sync -- <source> [--limit N] [--login] [--full]';
const fail = (message: string, code: number): never => {
  console.error(message);
  process.exit(code);
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { limit: { type: 'string' }, login: { type: 'boolean' }, full: { type: 'boolean' } },
});
const source = getSource(positionals[0] ?? fail(USAGE, 1));
const limit = values.limit === undefined ? null : Number(values.limit);
if (limit !== null && !(Number.isInteger(limit) && limit > 0)) fail(`--limit must be a positive integer\n${USAGE}`, 1);

// Some saved-posts URLs need the account username; it lives in .env (gitignored).
try { process.loadEnvFile(); } catch { /* no .env file */ }
const username = source.usernameEnv ? (process.env[source.usernameEnv] ?? '') : '';
if (source.usernameEnv && !/^[A-Za-z0-9._]{1,30}$/.test(username)) {
  fail(`set ${source.usernameEnv}=<your username> in a .env file at the repo root`, 1);
}

const isAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (err) { return (err as NodeJS.ErrnoException).code === 'EPERM'; }
};

/** Exclusive lock with the PID inside; a lock left by a dead process is taken over. */
function acquireLock(): void {
  for (;;) {
    try {
      const fd = openSync(LOCK_PATH, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      const pid = Number(readFileSync(LOCK_PATH, 'utf8'));
      if (Number.isInteger(pid) && pid > 0 && isAlive(pid)) fail(`another sync is running (pid ${pid})`, 3);
      rmSync(LOCK_PATH, { force: true });
    }
  }
}

// data/ does not exist yet on the very first run.
mkdirSync(DATA_DIR, { recursive: true });
acquireLock();
let exitCode = 0;
try {
  const context = await chromium.launchPersistentContext(SESSION_DIR, {
    headless: values.login ? false : HEADLESS, channel: BROWSER_CHANNEL, viewport: { width: 1280, height: 900 },
  });
  try {
    if (values.login) {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(source.savedUrl(username));
      console.log('Log in in the browser window; it closes by itself once the saved page opens.');
      await page.waitForURL(source.savedPagePattern, { timeout: 0 });
      console.log('Session saved.');
    } else {
      const repo = createPostRepository(getDb());
      const { summary, error } = await runSync({ source, username, context, repo, limit, full: values.full ?? false });
      await context.close();
      // Posts imported before an error are valid, so they get embedded either way.
      const embeds = await embedPending(repo);
      summary.embedPending = embeds.pending;
      console.log(
        `stop=${summary.stop} new=${summary.new} known=${summary.known} adaptFailures=${summary.adaptFailures} ` +
        `thumbnailFailures=${summary.thumbnailFailures} embedded=${embeds.done} embedPending=${embeds.pending}` +
        (embeds.error ? ` (Ollama: ${embeds.error}; run \`npm run embed\` later)` : ''),
      );
      if (error !== undefined) throw error;
    }
  } finally {
    await context.close();
  }
} catch (err) {
  console.error((err as Error).message);
  exitCode = err instanceof SessionError ? 2 : 1;
} finally {
  rmSync(LOCK_PATH, { force: true });
}
process.exit(exitCode);
