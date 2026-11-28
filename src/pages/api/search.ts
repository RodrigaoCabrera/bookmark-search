import type { APIRoute } from 'astro';
import { BROWSE_PAGE } from '../../config.ts';
import type { Filters, MediaType, SearchResponse, SourceName } from '../../domain/post.ts';
import { getSearchServices } from '../../search/hybrid.ts';

const SOURCES: readonly SourceName[] = ['instagram', 'linkedin'];
const TYPES: readonly MediaType[] = ['image', 'video', 'carousel', 'text'];

const json = (body: SearchResponse, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Parsed = { q: string; filters: Filters; offset: number } | { error: string };

function parse(params: URLSearchParams): Parsed {
  const q = params.get('q') ?? '';
  if (q.length > 200) return { error: 'q is longer than 200 characters' };
  const filters: Filters = {};
  const source = params.get('source');
  if (source) {
    if (!SOURCES.includes(source as SourceName)) return { error: 'invalid source' };
    filters.source = source as SourceName;
  }
  const type = params.get('type');
  if (type) {
    if (!TYPES.includes(type as MediaType)) return { error: 'invalid type' };
    filters.type = type as MediaType;
  }
  const author = params.get('author');
  if (author) {
    if (author.length > 100) return { error: 'author is longer than 100 characters' };
    filters.author = author;
  }
  const offset = Number(params.get('offset') ?? '0');
  if (!Number.isInteger(offset) || offset < 0 || offset % BROWSE_PAGE !== 0) return { error: 'invalid offset' };
  return { q, filters, offset };
}

export const GET: APIRoute = async ({ url, request }) => {
  const parsed = parse(url.searchParams);
  if ('error' in parsed) return json({ ok: false, error: parsed.error }, 400);
  try {
    const data = await getSearchServices().search({ ...parsed, signal: request.signal });
    return json({ ok: true, data });
  } catch (err) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error('search failed', err);
    return json({ ok: false, error: 'search failed' }, 500);
  }
};
