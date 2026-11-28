import { isRecord, type Json } from '../common.ts';

export { isRecord, str, type Json } from '../common.ts';

/** Saved-feed items wrap the post in `media`. */
export const mediaOf = (item: unknown): Json | undefined =>
  isRecord(item) && isRecord(item['media']) ? item['media'] : undefined;
