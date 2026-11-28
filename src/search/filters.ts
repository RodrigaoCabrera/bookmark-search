import { and, eq, type SQL } from 'drizzle-orm';
import type { Filters } from '../domain/post.ts';
import { posts } from '../db/schema.ts';

/** Fields a filter can be evaluated against, both in SQL and on the in-memory vector metadata. */
export type FilterableMeta = { source: string; authorHandle: string; mediaType: string };

// Single definition of which Post field each filter maps to; SQL and JS are derived from it.
const FIELDS = {
  source: { column: posts.source, key: 'source' },
  author: { column: posts.authorHandle, key: 'authorHandle' },
  type: { column: posts.mediaType, key: 'mediaType' },
} as const;

const active = (filters: Filters) =>
  (Object.keys(FIELDS) as (keyof Filters)[]).flatMap((f) => {
    const value = filters[f];
    return value === undefined ? [] : [{ ...FIELDS[f], value }];
  });

export const toSqlWhere = (filters: Filters): SQL | undefined =>
  and(...active(filters).map((f) => eq(f.column, f.value)));

export function toPredicate(filters: Filters): (meta: FilterableMeta) => boolean {
  const list = active(filters);
  return (meta) => list.every((f) => meta[f.key] === f.value);
}
