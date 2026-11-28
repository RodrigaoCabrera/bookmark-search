import { EMBED_BATCH, EMBED_MODEL, KEEP_ALIVE, OLLAMA_BATCH_TIMEOUT_MS, OLLAMA_HOST, OLLAMA_TIMEOUT_MS } from '../config.ts';
import type { EmbeddingInput, PostRepository } from '../db/post-repository.ts';

export class OllamaUnavailableError extends Error {
  override name = 'OllamaUnavailableError';
}

/** The single text embedded per post: author, caption and image alt text. */
export const embeddingText = (p: Omit<EmbeddingInput, 'id'>): string =>
  `${p.authorHandle} ${p.authorName ?? ''}\n${p.text}\n${p.altText}`;

function normalize(values: readonly number[]): Float32Array {
  const v = Float32Array.from(values);
  const norm = Math.hypot(...v);
  return norm === 0 ? v : v.map((x) => x / norm);
}

export async function embed(
  texts: string[],
  opts: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Float32Array[]> {
  const signals = [AbortSignal.timeout(opts.timeoutMs ?? OLLAMA_TIMEOUT_MS)];
  if (opts.signal) signals.push(opts.signal); // AbortSignal.any() throws on undefined
  let res: Response;
  try {
    res = await fetch(`${OLLAMA_HOST}/api/embed`, {
      method: 'POST',
      body: JSON.stringify({ model: EMBED_MODEL, input: texts, keep_alive: KEEP_ALIVE }),
      signal: AbortSignal.any(signals),
    });
  } catch (err) {
    // The caller cancelled (a newer search): not an Ollama outage.
    if (opts.signal?.aborted) throw err;
    throw new OllamaUnavailableError(`Ollama did not respond: ${(err as Error).message}`);
  }
  if (!res.ok) throw new OllamaUnavailableError(`Ollama returned ${res.status}`);
  const body = (await res.json()) as { embeddings?: unknown };
  if (!Array.isArray(body.embeddings) || body.embeddings.length !== texts.length) {
    throw new OllamaUnavailableError('Ollama returned an unexpected embeddings payload');
  }
  return (body.embeddings as number[][]).map(normalize);
}

export type EmbedResult = { done: number; pending: number; error?: string };

/** Idempotent: embeds every live post lacking a vector of EMBED_MODEL. Stops at the first Ollama failure. */
export async function embedPending(repo: PostRepository, embedFn: typeof embed = embed): Promise<EmbedResult> {
  let done = 0;
  for (;;) {
    const batch = repo.pendingEmbeddings(EMBED_MODEL, EMBED_BATCH);
    if (batch.length === 0) return { done, pending: 0 };
    let vectors: Float32Array[];
    try {
      vectors = await embedFn(batch.map(embeddingText), { timeoutMs: OLLAMA_BATCH_TIMEOUT_MS });
    } catch (err) {
      if (!(err instanceof OllamaUnavailableError)) throw err;
      return { done, pending: repo.pendingEmbeddingCount(EMBED_MODEL), error: err.message };
    }
    repo.transaction(() => batch.forEach((p, i) => repo.setEmbedding(p.id, vectors[i]!, EMBED_MODEL)));
    done += batch.length;
  }
}

let warming: Promise<void> | null = null;

/**
 * Loads the model without waiting, at most one load in flight. Long timeout on purpose:
 * Ollama cancels a model load when its request is aborted (step 0), and a cold load
 * (2.5 s measured) outlasts the 2 s search timeout, so searches alone never load it.
 */
export function warm(): void {
  warming ??= embed(['warm'], { timeoutMs: OLLAMA_BATCH_TIMEOUT_MS })
    .then(() => {}, () => {})
    .finally(() => { warming = null; });
}
