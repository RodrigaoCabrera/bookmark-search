import type { Source } from './source.ts';
import { instagram } from './instagram/index.ts';
import { linkedin } from './linkedin/index.ts';

export const sources = { instagram, linkedin } satisfies Record<string, Source>;

export function getSource(name: string): Source {
  const source = (sources as Record<string, Source>)[name];
  if (!source) throw new Error(`unknown source "${name}"; valid: ${Object.keys(sources).join(', ')}`);
  return source;
}
