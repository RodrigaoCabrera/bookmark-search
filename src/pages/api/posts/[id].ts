import type { APIRoute } from 'astro';
import { rm } from 'node:fs/promises';
import { MEDIA_DIR } from '../../../config.ts';
import { resolveMediaPath } from '../../../media.ts';
import { getSearchServices } from '../../../search/hybrid.ts';

const ID = /^(instagram|linkedin):[A-Za-z0-9_-]{5,40}$/;

/** Soft delete: the post stays known, so the sync never imports it again. */
export const DELETE: APIRoute = async ({ params }) => {
  const id = params.id ?? '';
  if (!ID.test(id)) return new Response(null, { status: 400 });
  const { repo, index } = getSearchServices();
  const { found, thumbnailPath } = repo.softDelete(id);
  if (!found) return new Response(null, { status: 404 });
  const file = thumbnailPath ? resolveMediaPath(MEDIA_DIR, thumbnailPath) : null;
  if (file) await rm(file, { force: true });
  index.invalidate();
  return new Response(null, { status: 204 });
};
