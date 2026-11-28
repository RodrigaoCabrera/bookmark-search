import type { MediaType, PostDraft } from '../../domain/post.ts';
import { AdaptError } from '../source.ts';
import { clean, isRecord, pickThumbnail, str, UNKNOWN_AUTHOR, type Candidate, type Json } from '../common.ts';
import { mediaOf } from './raw.ts';
import { externalIdOf } from './client.ts';

export const ADAPTER_VERSION = 1;

const MEDIA_TYPES: Record<number, MediaType> = { 1: 'image', 2: 'video', 8: 'carousel' };

function candidatesOf(media: Json): Candidate[] {
  const iv = media['image_versions2'];
  const list = isRecord(iv) && Array.isArray(iv['candidates']) ? iv['candidates'] : [];
  return list.flatMap((c) => {
    const url = isRecord(c) ? str(c['url']) : undefined;
    return url && typeof c['width'] === 'number' ? [{ width: c['width'], url }] : [];
  });
}

function altTextOf(media: Json): string {
  const children = Array.isArray(media['carousel_media']) ? media['carousel_media'] : [];
  const alts = [media, ...children].map((m) => (isRecord(m) ? str(m['accessibility_caption']) : undefined));
  return clean(alts.filter((a) => a !== undefined).join('\n'));
}

export function adapt(item: unknown): PostDraft {
  const code = externalIdOf(item);
  const media = mediaOf(item) as Json; // externalIdOf already proved it exists
  const mediaType = MEDIA_TYPES[media['media_type'] as number];
  if (!mediaType) throw new AdaptError(`unknown media_type ${String(media['media_type'])}`, code);

  const user = isRecord(media['user']) ? media['user'] : undefined;
  const name = str(user?.['full_name']);
  const caption = isRecord(media['caption']) ? str(media['caption']['text']) : undefined;
  const takenAt = media['taken_at'];
  const isReel = media['product_type'] === 'clips';

  return {
    source: 'instagram',
    externalId: code,
    url: `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${code}/`,
    author: { handle: clean(str(user?.['username']) ?? UNKNOWN_AUTHOR), ...(name ? { name: clean(name) } : {}) },
    text: clean(caption ?? ''),
    altText: altTextOf(media),
    mediaType,
    thumbnailUrl: pickThumbnail(candidatesOf(media)),
    publishedAt: typeof takenAt === 'number' ? new Date(takenAt * 1000) : null,
    raw: item,
  };
}
