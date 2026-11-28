import type { APIRoute } from 'astro';
import type { SourceName } from '../../domain/post.ts';
import { sources } from '../../sources/registry.ts';
import { listRuns, startSync } from '../../sync/web-runner.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = () => json({ runs: listRuns() });

/** POST /api/sync?source=instagram[&login=1] starts a sync (or a headed login) and answers at once. */
export const POST: APIRoute = ({ request, url }) => {
  // A cross-site page could POST here without a preflight; the middleware only checks Host.
  if (request.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);
  const source = url.searchParams.get('source') ?? '';
  if (!Object.hasOwn(sources, source)) return json({ error: 'invalid source' }, 400);
  const started = startSync(source as SourceName, url.searchParams.get('login') === '1');
  return started ? json({ started: true }, 202) : json({ error: 'a sync is already running' }, 409);
};
