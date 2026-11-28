import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { MEDIA_DIR } from '../../config.ts';
import { CONTENT_TYPES, resolveMediaPath } from '../../media.ts';

export const GET: APIRoute = async ({ params }) => {
  const file = resolveMediaPath(MEDIA_DIR, params.path ?? '');
  const type = file ? CONTENT_TYPES[extname(file).slice(1)] : undefined;
  if (!file || !type) return new Response(null, { status: 404 });
  try {
    return new Response(await readFile(file), {
      headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
};
