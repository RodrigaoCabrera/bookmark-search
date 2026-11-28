import { READAPT_BATCH } from '../src/config.ts';
import { getDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { embedPending } from '../src/embeddings/ollama.ts';
import { getSource } from '../src/sources/registry.ts';
import { AdaptError } from '../src/sources/source.ts';

const name = process.argv[2];
if (!name) {
  console.error('usage: npm run readapt -- <source>');
  process.exit(1);
}
const source = getSource(name);
const repo = createPostRepository(getDb());

let updated = 0;
const failed: string[] = [];
let afterId = '';
for (;;) {
  const rows = repo.iterateRaw(source.name, source.adapterVersion, afterId, READAPT_BATCH);
  if (rows.length === 0) break;
  repo.transaction(() => {
    for (const row of rows) {
      try {
        repo.updateFromDraft(row.id, source.adapt(JSON.parse(row.rawJson)), source.adapterVersion);
        updated++;
      } catch (err) {
        if (!(err instanceof AdaptError)) throw err;
        failed.push(err.externalId ?? row.id);
      }
    }
  });
  afterId = rows.at(-1)!.id;
}
if (failed.length > 0) console.warn(`adapter failures: ${failed.join(', ')}`);
const embeds = await embedPending(repo);
console.log(`updated=${updated} failed=${failed.length} embedded=${embeds.done} embedPending=${embeds.pending}`);
