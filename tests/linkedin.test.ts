import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adapt } from '../src/sources/linkedin/adapter.ts';
import { externalIdOf, extractItems, isSavedResponse, nextPageUrl } from '../src/sources/linkedin/client.ts';
import { AdaptError, FeedError, TransientFeedError } from '../src/sources/source.ts';

// Trimmed from the real saved feed (2026-11-23): video, image, link preview, text-only, saved link.
const fixture = (name: string): any =>
  JSON.parse(readFileSync(new URL(`./fixtures/linkedin/${name}.json`, import.meta.url), 'utf8'));
const items = (): any[] => extractItems(fixture('page')).items;

describe('linkedin extractItems', () => {
  it('resolves the referenced posts in saved order and keeps paging', () => {
    const page = fixture('page');
    page.included.reverse(); // order must come from elements, not from included
    const { items, hasMore } = extractItems(page);
    expect(hasMore).toBe(true);
    expect(items.map((i: any) => i.trackingUrn)).toEqual([
      'urn:li:activity:7516901498560037075', 'urn:li:activity:7526646114116267375',
      'urn:li:activity:7491103088113682473', 'urn:li:activity:7516591866536660516',
      'urn:li:article:8093917833078894184',
    ]);
  });

  it('reads the last page: no elements and an empty token', () => {
    expect(extractItems(fixture('last-page'))).toEqual({ items: [], hasMore: false });
  });

  it('throws FeedError when the cluster or the token is missing', () => {
    expect(() => extractItems(null)).toThrow(FeedError);
    expect(() => extractItems({ data: { data: {} } })).toThrow(FeedError);
    const page = fixture('page');
    delete page.data.data.searchDashClustersByAll.metadata.paginationToken;
    expect(() => extractItems(page)).toThrow(FeedError);
  });

  it('throws TransientFeedError when LinkedIn answers with blockedQueryError', () => {
    const page = fixture('page');
    page.data.data.searchDashClustersByAll.metadata = { blockedQueryError: { title: { text: '¡Es culpa nuestra!' } }, paginationToken: null };
    expect(() => extractItems(page)).toThrow(TransientFeedError);
  });

  it('turns a dangling reference into an item that fails adapting', () => {
    const page = fixture('page');
    page.included.shift();
    const [first] = extractItems(page).items;
    expect(() => externalIdOf(first)).toThrow(AdaptError);
  });
});

describe('linkedin nextPageUrl', () => {
  const base = 'https://www.linkedin.com/voyager/api/graphql?variables=';
  const tail = 'query:(flagshipSearchIntent:SEARCH_MY_ITEMS_SAVED_POSTS))&queryId=voyagerSearchDashClusters.abc';

  it('moves start forward and sets the new token, on the first page and later ones', () => {
    const page = fixture('page'); // start 20, count 10
    const token = encodeURIComponent(page.data.data.searchDashClustersByAll.metadata.paginationToken);
    const want = `${base}(start:30,paginationToken:${token},${tail}`;
    expect(nextPageUrl(page, `${base}(start:20,${tail}`)).toBe(want);
    expect(nextPageUrl(page, `${base}(start:20,paginationToken:old%3D,${tail}`)).toBe(want);
  });

  it('returns null on the last page', () => {
    expect(nextPageUrl(fixture('last-page'), `${base}(start:1180,${tail}`)).toBeNull();
  });

  it('only listens to the saved-posts query', () => {
    expect(isSavedResponse(`${base}(start:0,${tail}`, 'application/vnd.linkedin.normalized+json+2.1')).toBe(true);
    expect(isSavedResponse(`${base}(count:4)&queryId=voyagerIdentityDashProfiles.x`, 'application/json')).toBe(false);
  });
});

describe('linkedin adapter', () => {
  it('adapts a video post', () => {
    const d = adapt(items()[0]);
    expect(d).toMatchObject({
      source: 'linkedin', externalId: '7516901498560037075', mediaType: 'video',
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7516901498560037075/',
      author: { handle: 'Autor 1' }, altText: '',
    });
    expect(d.text).toMatch(/^He creado 3 plugins/);
    expect(d.thumbnailUrl).toMatch(/^https:\/\/dms\.licdn\.com\/playlist\/vid\//);
    expect(d.publishedAt!.toISOString().slice(0, 10)).toBe('2026-10-16');
  });

  it('adapts an image post with the smallest preview of at least 320 px', () => {
    const d = adapt(items()[1]);
    expect(d.mediaType).toBe('image');
    expect(d.thumbnailUrl).toMatch(/^https:\/\/media\.licdn\.com\/dms\/image\/.+\/image-shrink_480\//);
  });

  it('keeps the link preview title and domain as alt text', () => {
    const d = adapt(items()[2]);
    expect(d.mediaType).toBe('image');
    expect(d.altText).toMatch(/^GitHub - cloudflare\/cloudflare-os.*\ngithub\.com$/s);
  });

  it('adapts a text-only post', () => {
    expect(adapt(items()[3])).toMatchObject({ mediaType: 'text', thumbnailUrl: null });
  });

  it('adapts a saved link: prefixed id, domain as author, no date', () => {
    expect(adapt(items()[4])).toMatchObject({
      externalId: 'article-8093917833078894184', author: { handle: 'fullstackopen.com' },
      text: '', altText: 'Full stack open\nfullstackopen.com', mediaType: 'text', publishedAt: null,
      url: 'https://www.linkedin.com/feed/update/urn:li:article:8093917833078894184/',
    });
  });

  it('strips the snippet sentinels and rejects unknown urns', () => {
    const item = items()[3];
    item.summary.text = 'a\u0002b\u0003c';
    expect(adapt(item).text).toBe('abc');
    expect(() => adapt({ trackingUrn: 'urn:li:share:1' })).toThrow(AdaptError);
  });
});
