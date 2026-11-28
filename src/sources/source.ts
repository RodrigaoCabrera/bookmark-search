import type { PostDraft, SourceName } from '../domain/post.ts';

export interface Source {
  name: SourceName;
  /** .env variable holding the account username that savedUrl needs, or null if it needs none. */
  usernameEnv: string | null;
  savedUrl(username: string): string;
  /** URL of the saved page once logged in; `--login` waits for it. */
  savedPagePattern: RegExp;
  isSavedResponse(url: string, contentType: string): boolean;
  isLoginRedirect(url: string): boolean;
  /** Throws FeedError if the item list or the end-of-feed signal is missing, TransientFeedError if the server failed this page. */
  extractItems(json: unknown): { items: unknown[]; hasMore: boolean };
  /** URL of the page after this response (fetched from currentUrl), or null if it has no cursor. */
  nextPageUrl(json: unknown, currentUrl: string): string | null;
  /** Throws AdaptError if the item has no id. */
  externalIdOf(item: unknown): string;
  /** Throws AdaptError (with externalId) if a required field is missing. */
  adapt(item: unknown): PostDraft;
  adapterVersion: number;
}

export class AdaptError extends Error {
  override name = 'AdaptError';
  constructor(message: string, readonly externalId?: string) {
    super(message);
  }
}

export class FeedError extends Error {
  override name = 'FeedError';
}

/** The server answered but said it failed this time; the same page can be requested again. */
export class TransientFeedError extends FeedError {
  override name = 'TransientFeedError';
}

export class SessionError extends Error {
  override name = 'SessionError';
}
