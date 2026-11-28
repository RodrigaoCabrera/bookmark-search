import { getDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { embedPending } from '../src/embeddings/ollama.ts';

const result = await embedPending(createPostRepository(getDb()));
console.log(`embedded=${result.done} pending=${result.pending}`);
if (result.error) {
  console.error(`Ollama: ${result.error}`);
  process.exit(1);
}
