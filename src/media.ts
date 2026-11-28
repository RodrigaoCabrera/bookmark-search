import { isAbsolute, relative, resolve } from 'node:path';

export const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png', gif: 'image/gif' };

/** Absolute path of a file inside root, or null if the request escapes it or is malformed. */
export function resolveMediaPath(root: string, requested: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    return null; // URIError, e.g. %E0%A4%A
  }
  const full = resolve(root, decoded);
  const rel = relative(root, full);
  // Not startsWith(root): that would let data/media2 through.
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return full;
}
