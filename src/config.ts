import { join } from 'node:path';

// All commands run via npm from the repo root, `npm start` included. import.meta.url is not
// used because after `astro build` it points into dist/server/chunks/.
export const ROOT = process.cwd();

export const DATA_DIR = join(ROOT, 'data');
export const DB_PATH = join(DATA_DIR, 'app.db');
export const MEDIA_DIR = join(DATA_DIR, 'media');
export const SESSION_DIR = join(DATA_DIR, '.session');
export const LOCK_PATH = join(DATA_DIR, '.sync.lock');
// Read from disk at runtime by migrate(), so migrations are not bundled.
export const MIGRATIONS_DIR = join(ROOT, 'src/db/migrations');

export const OLLAMA_HOST = 'http://127.0.0.1:11434';
export const EMBED_MODEL = 'bge-m3';
export const EMBED_BATCH = 32;
export const KEEP_ALIVE = '1h';
export const OLLAMA_TIMEOUT_MS = 2000;
export const OLLAMA_BATCH_TIMEOUT_MS = 60000;

export const READAPT_BATCH = 500;

// Step 0: warm p95 = 82 ms, under the 200 ms threshold.
export const SEARCH_MODE: 'single' | 'two-speed' = 'single';
// Step 0 hypothesis: relevant >= 0.57, noise ~0.50. Tune with `npm run eval`.
export const MIN_COSINE = 0.52;
export const FTS_TOP_N = 50;
export const VECTOR_TOP_N = 50;
export const RRF_K = 60;
export const RESULT_LIMIT = 30;
export const BROWSE_PAGE = 60;

export const PAGE_PAUSE_MS: readonly [number, number] = [2000, 5000];
export const RESPONSE_WAIT_MS = 15000;

export const HEADLESS = true;
export const BROWSER_CHANNEL = 'chromium';

export const PORT = 4321;
export const ALLOWED_HOSTS: readonly string[] = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
