// Initial stopwords; tuned with `npm run eval`. Stored lowercase and without accents.
export const STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'al', 'con', 'de', 'del', 'el', 'en', 'es', 'la', 'las', 'lo', 'los', 'para', 'por', 'que', 'se', 'sin',
  'su', 'un', 'una', 'y', 'o', 'como',
  'the', 'an', 'and', 'or', 'of', 'to', 'for', 'in', 'on', 'with', 'is',
]);

const HAS_WORD_CHAR = /[\p{L}\p{N}]/u;
const ALPHANUMERIC = /^[\p{L}\p{N}]+$/u;
const stripAccents = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Builds a safe FTS5 MATCH expression: every token quoted (so FTS operators are plain words),
 * OR-joined, with a prefix `*` on the last token only if it is alphanumeric. Null if nothing is left.
 */
export function toFtsQuery(input: string): string | null {
  const tokens = input.toLowerCase().split(/\s+/)
    .filter((t) => HAS_WORD_CHAR.test(t) && !STOPWORDS.has(stripAccents(t)));
  if (tokens.length === 0) return null;
  return tokens
    .map((t, i) => `"${t.replaceAll('"', '""')}"${i === tokens.length - 1 && ALPHANUMERIC.test(t) ? '*' : ''}`)
    .join(' OR ');
}
