import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, EMBED_MODEL } from '../src/config.ts';
import { getDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { embed } from '../src/embeddings/ollama.ts';
import { createSearch } from '../src/search/hybrid.ts';
import { createVectorIndex } from '../src/search/vector-index.ts';

// [{ q, expected: [shortcode, ...] }]; kept out of git under data/.
type Golden = { q: string; expected: string[] };
const golden = JSON.parse(readFileSync(join(DATA_DIR, 'golden-queries.json'), 'utf8')) as Golden[];

const repo = createPostRepository(getDb());
const index = createVectorIndex(repo, EMBED_MODEL);
let embedMs = 0;
const timedEmbed: typeof embed = async (...args) => {
  const t = performance.now();
  try { return await embed(...args); } finally { embedMs += performance.now() - t; }
};
const search = createSearch({ repo, index, embed: timedEmbed });

index.refreshIfStale(); // load the matrix before timing
await embed(['warm'], { timeoutMs: 60000 });

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? 0;
const rows: { embed: number; search: number }[] = [];
let hits = 0;
for (const { q, expected } of golden) {
  embedMs = 0;
  const t = performance.now();
  const { results, semanticAvailable } = await search({ q, filters: {} });
  const total = performance.now() - t;
  rows.push({ embed: embedMs, search: total - embedMs });
  const top = results.slice(0, 10).map((r) => r.id.split(':')[1]);
  const pos = expected.map((code) => top.indexOf(code)).filter((i) => i >= 0);
  const hit = pos.length > 0;
  if (hit) hits++;
  console.log(
    `${hit ? 'OK  ' : 'MISS'} ${q.padEnd(40)} pos=${hit ? Math.min(...pos) + 1 : '-'} ` +
    `embed=${embedMs.toFixed(0)}ms search=${(total - embedMs).toFixed(0)}ms${semanticAvailable ? '' : ' (no semantic)'}`,
  );
}
const e = rows.map((r) => r.embed);
const s = rows.map((r) => r.search);
console.log(
  `\ntop-10 hits: ${hits}/${golden.length}  p95 embed=${p95(e).toFixed(0)}ms search=${p95(s).toFixed(0)}ms ` +
  `total=${p95(rows.map((r) => r.embed + r.search)).toFixed(0)}ms`,
);
