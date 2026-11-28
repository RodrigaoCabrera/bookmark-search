import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adapt } from '../src/sources/instagram/adapter.ts';
import { pickThumbnail } from '../src/sources/common.ts';
import { extractItems, externalIdOf } from '../src/sources/instagram/client.ts';
import { AdaptError, FeedError } from '../src/sources/source.ts';

const fixture = (name: string): any =>
  JSON.parse(readFileSync(new URL(`./fixtures/instagram/${name}.json`, import.meta.url), 'utf8'));
const url320 = (item: any): string =>
  item.media.image_versions2.candidates.find((c: any) => c.width === 320).url;

describe('instagram adapter', () => {
  it('adapts an image', () => {
    const item = fixture('image');
    const d = adapt(item);
    expect(d).toMatchObject({
      source: 'instagram', externalId: 'Fxf24cc2909', url: 'https://www.instagram.com/p/Fxf24cc2909/',
      author: { handle: 'autor_2', name: 'Autor 2' }, mediaType: 'image', altText: '',
      publishedAt: new Date(1794811088 * 1000), thumbnailUrl: url320(item),
    });
    expect(d.text).toMatch(/^Captures WiFi traffic/);
    expect(d.raw).toBe(item);
  });

  it('adapts a carousel and joins the alt text of its images', () => {
    const item = fixture('carousel');
    const d = adapt(item);
    expect(d.mediaType).toBe('carousel');
    expect(d.url).toBe('https://www.instagram.com/p/Fxe36aae43b/');
    expect(d.author).toEqual({ handle: 'autor_1', name: 'Autor 1' });
    expect(d.altText.split('\n')).toHaveLength(3);
    expect(d.altText).toContain('videogame controller');
    expect(d.thumbnailUrl).toBe(url320(item));
  });

  it('adapts a reel with a /reel/ url', () => {
    const d = adapt(fixture('reel'));
    expect(d.mediaType).toBe('video');
    expect(d.url).toBe('https://www.instagram.com/reel/Fx4b53d15b5/');
    expect(d.author.handle).toBe('autor_5');
  });

  it('throws AdaptError without externalId when code is missing', () => {
    const item = fixture('image');
    delete item.media.code;
    for (const fn of [() => externalIdOf(item), () => adapt(item)]) {
      expect(fn).toThrow(AdaptError);
      try { fn(); } catch (e) { expect((e as AdaptError).externalId).toBeUndefined(); }
    }
  });

  it('throws AdaptError with externalId when media_type is unknown', () => {
    const item = fixture('image');
    item.media.media_type = 99;
    expect(() => adapt(item)).toThrow(expect.objectContaining({ name: 'AdaptError', externalId: 'Fxf24cc2909' }));
  });

  it('uses "desconocido" when the item has no user (saved ads)', () => {
    const item = fixture('image');
    delete item.media.user;
    expect(adapt(item).author).toEqual({ handle: 'desconocido' });
  });

  it('handles a missing caption', () => {
    const item = fixture('image');
    item.media.caption = null;
    expect(adapt(item).text).toBe('');
  });

  it('strips the snippet sentinels from the caption', () => {
    const item = fixture('image');
    item.media.caption.text = 'a\u0002b\u0003c\nd';
    expect(adapt(item).text).toBe('abc\nd');
  });

  it('picks the thumbnail: smallest >= 320, else largest, else null', () => {
    expect(pickThumbnail([{ width: 640, url: 'a' }, { width: 320, url: 'b' }, { width: 150, url: 'c' }])).toBe('b');
    expect(pickThumbnail([{ width: 150, url: 'c' }, { width: 240, url: 'd' }])).toBe('d');
    expect(pickThumbnail([])).toBeNull();
  });
});

describe('instagram extractItems', () => {
  it('reads a middle page', () => {
    expect(extractItems(fixture('page'))).toMatchObject({ hasMore: true, items: { length: 3 } });
  });

  it('reads the last page', () => {
    expect(extractItems(fixture('last-page'))).toMatchObject({ hasMore: false, items: { length: 2 } });
  });

  it('throws FeedError when the end-of-feed signal is missing', () => {
    const page = fixture('page');
    delete page.more_available;
    expect(() => extractItems(page)).toThrow(FeedError);
  });

  it('throws FeedError when the items list is missing', () => {
    expect(() => extractItems({ more_available: true })).toThrow(FeedError);
    expect(() => extractItems(null)).toThrow(FeedError);
  });
});

describe('instagram nextPageUrl', () => {
  it('builds the next page url from next_max_id, or null without a cursor', async () => {
    const { nextPageUrl } = await import('../src/sources/instagram/client.ts');
    expect(nextPageUrl({ next_max_id: 'AQ+b/c' })).toBe('https://www.instagram.com/api/v1/feed/saved/posts/?max_id=AQ%2Bb%2Fc');
    expect(nextPageUrl({})).toBeNull();
    expect(nextPageUrl(null)).toBeNull();
  });
});
