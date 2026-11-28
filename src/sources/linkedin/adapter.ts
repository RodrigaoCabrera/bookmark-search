import type { MediaType, PostDraft } from '../../domain/post.ts';
import { clean, isRecord, pickThumbnail, str, UNKNOWN_AUTHOR, type Candidate, type Json } from '../common.ts';
import { externalIdOf } from './client.ts';

export const ADAPTER_VERSION = 1;

const textOf = (v: unknown): string | undefined => (isRecord(v) ? str(v['text']) : undefined);

/** Preview image of the post (not the author's photo): rootUrl + segment; video previews carry a full URL. */
function candidatesOf(embedded: Json | undefined): Candidate[] {
  const image = isRecord(embedded?.['image']) ? embedded['image'] : undefined;
  const attrs = Array.isArray(image?.['attributes']) ? image['attributes'] : [];
  return attrs.flatMap((a) => {
    const detail = isRecord(a) && isRecord(a['detailData']) ? a['detailData'] : undefined;
    const vector = isRecord(detail?.['vectorImage']) ? detail['vectorImage'] : undefined;
    const root = typeof vector?.['rootUrl'] === 'string' ? vector['rootUrl'] : '';
    const artifacts = Array.isArray(vector?.['artifacts']) ? vector['artifacts'] : [];
    return artifacts.flatMap((art) => {
      const segment = isRecord(art) ? str(art['fileIdentifyingUrlPathSegment']) : undefined;
      const url = segment ? root + segment : '';
      return url.startsWith('https://') && typeof art['width'] === 'number' ? [{ width: art['width'], url }] : [];
    });
  });
}

/** Activity ids carry their creation time in ms in the top 41 bits; it matched the "1 semana" labels of all 40 items checked. */
const activityTime = (id: string): Date => new Date(Number(BigInt(id) >> 22n));

export function adapt(item: unknown): PostDraft {
  const externalId = externalIdOf(item);
  const entity = item as Json; // externalIdOf already proved it is a record with a trackingUrn
  const embedded = isRecord(entity['entityEmbeddedObject']) ? entity['entityEmbeddedObject'] : undefined;
  const thumbnailUrl = pickThumbnail(candidatesOf(embedded));
  const mediaType: MediaType = embedded?.['showPlayButton'] === true ? 'video' : thumbnailUrl ? 'image' : 'text';

  // Link previews: the page title and its domain. Saved links have no author, so the domain stands in.
  const linkTitle = textOf(embedded?.['title']);
  const linkDomain = textOf(embedded?.['primarySubtitle']);
  const name = textOf(entity['title']);

  return {
    source: 'linkedin',
    externalId,
    url: `https://www.linkedin.com/feed/update/${String(entity['trackingUrn'])}/`,
    author: { handle: clean(name ?? linkDomain ?? UNKNOWN_AUTHOR) },
    text: clean(textOf(entity['summary']) ?? ''),
    altText: clean([linkTitle, linkDomain].filter((s) => s !== undefined).join('\n')),
    mediaType,
    thumbnailUrl,
    publishedAt: externalId.startsWith('article-') ? null : activityTime(externalId),
    raw: item,
  };
}
