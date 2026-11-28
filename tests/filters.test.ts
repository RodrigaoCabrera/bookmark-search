import { describe, expect, it } from 'vitest';
import type { Filters, MediaType, SourceName } from '../src/domain/post.ts';
import { toPredicate } from '../src/search/filters.ts';
import { makePost, newRepo } from './helpers.ts';

const SOURCES: SourceName[] = ['instagram', 'linkedin'];
const TYPES: MediaType[] = ['image', 'video', 'carousel'];
const AUTHORS = ['ana', 'beto', 'caro'];

describe('filters parity (SQL vs in-memory)', () => {
  const repo = newRepo();
  const posts = Array.from({ length: 20 }, (_, i) => makePost(`POST${String(i).padStart(2, '0')}`, {
    source: SOURCES[i % 2]!, mediaType: TYPES[i % 3]!, handle: AUTHORS[(i * 7) % 3]!, savedOrder: i,
  }));
  posts.forEach((p) => repo.insert(p));
  const metas = posts.map((p) => ({ id: p.id, source: p.source, authorHandle: p.author.handle, mediaType: p.mediaType }));

  const combos: Filters[] = [];
  for (const source of [undefined, ...SOURCES]) for (const type of [undefined, ...TYPES]) for (const author of [undefined, ...AUTHORS]) {
    combos.push({ ...(source ? { source } : {}), ...(type ? { type } : {}), ...(author ? { author } : {}) });
  }

  it.each(combos)('%j gives the same ids', (filters) => {
    const sql = repo.browse(filters, 0, 100).map((r) => r.id).sort();
    const js = metas.filter(toPredicate(filters)).map((m) => m.id).sort();
    expect(sql).toEqual(js);
  });
});
