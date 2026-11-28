import { createDb } from '../src/db/client.ts';
import { createPostRepository } from '../src/db/post-repository.ts';
import { toPostId, type MediaType, type Post, type SourceName } from '../src/domain/post.ts';

export const newRepo = () => createPostRepository(createDb(':memory:'));

export const makePost = (
  externalId: string,
  over: { text?: string; altText?: string; handle?: string; mediaType?: MediaType; source?: SourceName; savedOrder?: number } = {},
): Post => {
  const source = over.source ?? 'instagram';
  return {
    source, externalId, id: toPostId(source, externalId), url: `https://www.instagram.com/p/${externalId}/`,
    author: { handle: over.handle ?? 'autor' }, text: over.text ?? '', altText: over.altText ?? '',
    mediaType: over.mediaType ?? 'image', thumbnailUrl: null, publishedAt: null, raw: {},
    thumbnailPath: null, savedOrder: over.savedOrder ?? 0, importedAt: new Date(), deletedAt: null, adapterVersion: 1,
  };
};
