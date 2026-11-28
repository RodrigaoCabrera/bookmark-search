import { isRecord, str, type Json } from '../common.ts';
import { AdaptError, FeedError, TransientFeedError } from '../source.ts';

// LinkedIn spike (2026-11-23): the saved page is an infinite scroll that loads 10 items per
// GraphQL call (one call per wheel scroll, 4 of 4); the last call has no elements and an empty token.
const SAVED_PAGE = 'https://www.linkedin.com/my-items/saved-posts/';
const GRAPHQL = 'https://www.linkedin.com/voyager/api/graphql';
const SAVED_INTENT = 'SEARCH_MY_ITEMS_SAVED_POSTS';

export const savedUrl = (): string => SAVED_PAGE;
export const savedPagePattern = /\/my-items\/saved-posts\//;

export const isSavedResponse = (url: string, contentType: string): boolean =>
  url.startsWith(GRAPHQL) && url.includes(SAVED_INTENT) && contentType.includes('json');

// Not observed (the spike ran logged in): the usual LinkedIn sign-in and challenge paths.
export const isLoginRedirect = (url: string): boolean => /linkedin\.com\/(login|authwall|checkpoint|uas\/login)/.test(url);

/** The response nests the result under data.data and keeps the posts in a separate `included` list. */
function clusterOf(json: unknown): { cluster: Json; included: unknown[] } {
  const outer = isRecord(json) && isRecord(json['data']) ? json['data'] : undefined;
  const inner = isRecord(outer?.['data']) ? outer['data'] : undefined;
  const cluster = isRecord(inner?.['searchDashClustersByAll']) ? inner['searchDashClustersByAll'] : undefined;
  if (!cluster || !Array.isArray(cluster['elements']) || !isRecord(cluster['metadata'])) {
    throw new FeedError('saved feed response has no searchDashClustersByAll');
  }
  return { cluster, included: isRecord(json) && Array.isArray(json['included']) ? json['included'] : [] };
}

export function extractItems(json: unknown): { items: unknown[]; hasMore: boolean } {
  const { cluster, included } = clusterOf(json);
  // Seen mid-run (start:160) as HTTP 200 with "¡Es culpa nuestra! Ya estamos en ello" and no token.
  if (isRecord((cluster['metadata'] as Json)['blockedQueryError'])) {
    throw new TransientFeedError('LinkedIn returned blockedQueryError for this page');
  }
  const byUrn = new Map(included.filter(isRecord).map((e) => [e['entityUrn'], e]));
  // Saved order is the order of elements[].items[], not of `included`.
  const urns = (cluster['elements'] as unknown[]).flatMap((el) =>
    isRecord(el) && Array.isArray(el['items']) ? el['items'] : [],
  ).flatMap((it) => {
    const urn = isRecord(it) && isRecord(it['item']) ? str(it['item']['*entityResult']) : undefined;
    return urn ? [urn] : []; // other card kinds (banners) carry no post; none seen in 1126 items
  });
  // A reference missing from `included` becomes an empty item, which fails adapting and is counted.
  const items = urns.map((urn) => byUrn.get(urn) ?? {});
  const token = (cluster['metadata'] as Json)['paginationToken'];
  // Never infer the end of the feed from a missing field: only an explicit string counts.
  if (typeof token !== 'string') throw new FeedError('saved feed response has no paginationToken');
  return { items, hasMore: items.length > 0 && token !== '' };
}

/** Same query with the next start and the new token; the queryId hash stays as the page sent it. */
export function nextPageUrl(json: unknown, currentUrl: string): string | null {
  const { cluster } = clusterOf(json);
  const token = str((cluster['metadata'] as Json)['paginationToken']);
  const paging = isRecord(cluster['paging']) ? cluster['paging'] : undefined;
  const start = paging?.['start'];
  const count = paging?.['count'];
  if (!token || typeof start !== 'number' || typeof count !== 'number' || !/start:\d+/.test(currentUrl)) return null;
  return currentUrl
    .replace(/start:\d+/, `start:${start + count}`)
    .replace(/(paginationToken:[^,]+,)?query:/, `paginationToken:${encodeURIComponent(token)},query:`);
}

const URN = /^urn:li:(activity|article):(\d+)$/;

/** Activities keep their numeric id; saved links (articles) get a prefix so both kinds never collide. */
export function externalIdOf(item: unknown): string {
  const m = URN.exec(isRecord(item) ? (str(item['trackingUrn']) ?? '') : '');
  if (!m) throw new AdaptError('item has no activity or article trackingUrn');
  return m[1] === 'activity' ? m[2]! : `article-${m[2]}`;
}
