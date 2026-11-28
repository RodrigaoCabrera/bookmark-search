// Guards and helpers shared by the source adapters, which read untyped JSON.
export type Json = Record<string, unknown>;

export const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

export const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);

// Strips control chars so no text can carry the snippet sentinels \u0002/\u0003.
export const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

export const UNKNOWN_AUTHOR = 'desconocido';

const MIN_THUMB_WIDTH = 320;
export type Candidate = { width: number; url: string };

/** Smallest image at least 320 px wide; the largest if none reaches it; null if there are none. */
export function pickThumbnail(candidates: readonly Candidate[]): string | null {
  const sorted = [...candidates].sort((a, b) => a.width - b.width);
  return (sorted.find((c) => c.width >= MIN_THUMB_WIDTH) ?? sorted.at(-1))?.url ?? null;
}
