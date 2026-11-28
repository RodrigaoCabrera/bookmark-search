import { AdaptError, FeedError } from '../source.ts';
import { isRecord, mediaOf, str } from './raw.ts';

const SAVED_API = 'https://www.instagram.com/api/v1/feed/saved/posts/';

export const savedUrl = (username: string): string => `https://www.instagram.com/${username}/saved/all-posts/`;

export const isSavedResponse = (url: string, contentType: string): boolean =>
  url.startsWith(SAVED_API) && contentType.includes('application/json');

export const isLoginRedirect = (url: string): boolean => /\/accounts\/login|\/challenge/.test(url);

export function extractItems(json: unknown): { items: unknown[]; hasMore: boolean } {
  if (!isRecord(json) || !Array.isArray(json['items'])) throw new FeedError('saved feed response has no items list');
  // Never infer the end of the feed from a missing field: only an explicit boolean counts.
  const more = json['more_available'];
  if (typeof more !== 'boolean') throw new FeedError('saved feed response has no more_available flag');
  return { items: json['items'], hasMore: more };
}

export function nextPageUrl(json: unknown): string | null {
  const cursor = isRecord(json) ? str(json['next_max_id']) : undefined;
  return cursor ? `${SAVED_API}?max_id=${encodeURIComponent(cursor)}` : null;
}

export function externalIdOf(item: unknown): string {
  const code = str(mediaOf(item)?.['code']);
  if (!code) throw new AdaptError('item has no media.code');
  return code;
}
