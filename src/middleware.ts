import type { MiddlewareHandler } from 'astro';
import { ALLOWED_HOSTS } from './config.ts';
import { warm } from './embeddings/ollama.ts';

const holder = globalThis as typeof globalThis & { __bookmarkWarmed?: boolean };

/** Rejects foreign Host headers (DNS rebinding) and warms the embedding model on the first request. */
export const onRequest: MiddlewareHandler = (ctx, next) => {
  if (!ALLOWED_HOSTS.includes(ctx.request.headers.get('host') ?? '')) {
    return new Response('Forbidden', { status: 403 });
  }
  if (!holder.__bookmarkWarmed) {
    holder.__bookmarkWarmed = true;
    warm();
  }
  return next();
};
