import type { Source } from '../source.ts';
import { adapt, ADAPTER_VERSION } from './adapter.ts';
import { extractItems, externalIdOf, isLoginRedirect, isSavedResponse, nextPageUrl, savedUrl } from './client.ts';

export const instagram: Source = {
  name: 'instagram',
  usernameEnv: 'INSTAGRAM_USERNAME',
  savedUrl,
  savedPagePattern: /\/saved\//,
  isSavedResponse,
  isLoginRedirect,
  extractItems,
  nextPageUrl,
  externalIdOf,
  adapt,
  adapterVersion: ADAPTER_VERSION,
};
