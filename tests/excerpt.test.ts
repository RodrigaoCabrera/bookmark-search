// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { renderExcerpt } from '../src/scripts/excerpt.ts';

const render = (s: string) => {
  const div = document.createElement('div');
  div.appendChild(renderExcerpt(s));
  return div;
};

describe('renderExcerpt', () => {
  it('creates only <mark> elements and shows HTML as text', () => {
    const div = render('<script>alert(1)</script> \u0002calendario\u0003 <img src=x onerror=alert(1)>');
    expect([...div.querySelectorAll('*')].map((e) => e.tagName)).toEqual(['MARK']);
    expect(div.querySelector('mark')!.textContent).toBe('calendario');
    expect(div.textContent).toBe('<script>alert(1)</script> calendario <img src=x onerror=alert(1)>');
  });

  it('ignores unbalanced sentinels without empty or nested marks', () => {
    expect(render('a\u0003b').innerHTML).toBe('ab');
    expect(render('\u0002a\u0002b').innerHTML).toBe('<mark>ab</mark>');
    expect(render('\u0002\u0003x').innerHTML).toBe('x');
    expect(render('\u0002a\u0003 y \u0002b\u0003').innerHTML).toBe('<mark>a</mark> y <mark>b</mark>');
  });
});

describe('fillOriginMarker', () => {
  it('renders one glyph per list, the bar for "both", and the explanation as label and tooltip', async () => {
    const { fillOriginMarker, ORIGIN_COPY } = await import('../src/scripts/origin.ts');
    const el = document.createElement('span');
    fillOriginMarker(el, 'both');
    expect([...el.children].map((c) => c.className)).toEqual(['glyph k', 'bar', 'glyph s', 'tip']);
    expect(el.querySelectorAll('svg path')).toHaveLength(2);
    expect(el.getAttribute('aria-label')).toBe(ORIGIN_COPY.both.tip);
    expect(el.querySelector('.tip')!.textContent).toBe(ORIGIN_COPY.both.tip);
    fillOriginMarker(el, 'semantic');
    expect([...el.children].map((c) => c.className)).toEqual(['glyph s', 'tip']);
    fillOriginMarker(el, undefined);
    expect(el.hidden).toBe(true);
    expect(el.childElementCount).toBe(0);
  });
});
