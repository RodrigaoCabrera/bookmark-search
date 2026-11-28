const OPEN = '\u0002';
const CLOSE = '\u0003';

/**
 * Turns a raw excerpt with FTS sentinels into text nodes and <mark> elements.
 * Never uses innerHTML: captions are untrusted. Unbalanced sentinels are ignored.
 */
export function renderExcerpt(excerpt: string, doc: Document = document): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  let mark: HTMLElement | null = null;
  let buffer = '';
  const flush = () => {
    if (buffer === '') return;
    (mark ?? fragment).appendChild(doc.createTextNode(buffer));
    buffer = '';
  };
  for (const ch of excerpt) {
    if (ch === OPEN && !mark) {
      flush();
      mark = doc.createElement('mark');
    } else if (ch === CLOSE && mark) {
      flush();
      if (mark.hasChildNodes()) fragment.appendChild(mark);
      mark = null;
    } else if (ch !== OPEN && ch !== CLOSE) {
      buffer += ch;
    }
  }
  flush();
  if (mark?.hasChildNodes()) fragment.appendChild(mark);
  return fragment;
}
