// Single source for the match-origin marker: used by the legend (server) and the cards (client).
export type Origin = 'keyword' | 'semantic' | 'both';
type Glyph = 'keyword' | 'semantic';

/** 16x16 stroke glyphs: a letter A for "same word", two overlapping circles for "same meaning". */
export const GLYPH_PATHS: Record<Glyph, string> = {
  keyword: 'M3.5 13 8 3l4.5 10M5.4 9.3h5.2',
  semantic: 'M6 4.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6Zm4 0a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6Z',
};

export const ORIGIN_COPY: Record<Origin, { label: string; tip: string; glyphs: Glyph[] }> = {
  keyword: {
    label: 'palabra',
    tip: 'Coincide por palabra: el post contiene lo que escribiste.',
    glyphs: ['keyword'],
  },
  semantic: {
    label: 'significado',
    tip: 'Coincide por significado: habla de lo mismo, aunque use otras palabras.',
    glyphs: ['semantic'],
  },
  both: {
    label: 'los dos',
    tip: 'Coincide por palabra y por significado: el resultado más confiable.',
    glyphs: ['keyword', 'semantic'],
  },
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function glyphEl(doc: Document, glyph: Glyph): HTMLElement {
  const wrap = doc.createElement('span');
  wrap.className = `glyph ${glyph === 'keyword' ? 'k' : 's'}`;
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', GLYPH_PATHS[glyph]);
  svg.append(path);
  wrap.append(svg);
  return wrap;
}

/** Fills a marker element for a card: glyph(s), the "los dos" bar, and a hover tooltip. */
export function fillOriginMarker(el: HTMLElement, origin: Origin | undefined, doc: Document = document): void {
  el.replaceChildren();
  el.hidden = !origin;
  if (!origin) return;
  const copy = ORIGIN_COPY[origin];
  copy.glyphs.forEach((g, i) => {
    if (i > 0) el.append(Object.assign(doc.createElement('span'), { className: 'bar' }));
    el.append(glyphEl(doc, g));
  });
  const tip = Object.assign(doc.createElement('span'), { className: 'tip', textContent: copy.tip });
  tip.setAttribute('aria-hidden', 'true');
  el.append(tip);
  el.dataset['origin'] = origin;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', copy.tip);
}
