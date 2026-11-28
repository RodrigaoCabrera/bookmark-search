import type { Source } from '../source.ts';
import { adapt, ADAPTER_VERSION } from './adapter.ts';
import { extractItems, externalIdOf, isLoginRedirect, isSavedResponse, nextPageUrl, savedPagePattern, savedUrl } from './client.ts';

export const linkedin: Source = {
  name: 'linkedin',
  usernameEnv: null,
  savedUrl,
  savedPagePattern,
  isSavedResponse,
  isLoginRedirect,
  extractItems,
  nextPageUrl,
  externalIdOf,
  adapt,
  adapterVersion: ADAPTER_VERSION,
};
