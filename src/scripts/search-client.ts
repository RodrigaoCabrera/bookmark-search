// Browser-only. Never import src/config.ts here (it uses Node APIs): settings arrive as data-* attributes.
import type { SearchResponse, SearchResultDto } from '../domain/post.ts';
import { renderExcerpt } from './excerpt.ts';
import { fillOriginMarker } from './origin.ts';

type Data = Extract<SearchResponse, { ok: true }>['data'];

const DEBOUNCE_MS = { single: 250, fast: 150, full: 600 } as const;
const TYPE_LETTER: Record<string, string> = { video: 'V', carousel: 'C', image: 'I', text: 'T' };
const TYPE_LABEL: Record<string, string> = { video: 'video', carousel: 'carrusel', image: 'imagen', text: 'texto' };

const $ = <T extends Element>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

/** Fills a card clone. Every Instagram-sourced string goes through textContent. */
function fillCard(card: HTMLElement, post: SearchResultDto): HTMLElement {
  card.dataset['id'] = post.id;
  $<HTMLAnchorElement>('.link', card).href = post.url;
  const img = $<HTMLImageElement>('.thumb img', card);
  const noThumb = $<HTMLElement>('.no-thumb', card);
  if (post.thumbnailPath) {
    img.src = `/media/${encodeURIComponent(post.thumbnailPath)}`;
    img.hidden = false;
    noThumb.hidden = true;
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    noThumb.hidden = false;
  }
  const roundel = $<HTMLElement>('.roundel', card);
  roundel.dataset['type'] = post.mediaType;
  roundel.textContent = TYPE_LETTER[post.mediaType] ?? '';
  $<HTMLElement>('.author', card).textContent = post.authorHandle;
  $<HTMLElement>('.type-label', card).textContent = `, ${TYPE_LABEL[post.mediaType] ?? ''}`;
  fillOriginMarker($<HTMLElement>('.origin', card), post.origin);
  $<HTMLElement>('.excerpt', card).replaceChildren(renderExcerpt(post.excerpt));
  return card;
}

export function initSearch(): void {
  const form = $<HTMLFormElement>('#search');
  const input = $<HTMLInputElement>('#q', form);
  const grid = $<HTMLElement>('#grid');
  const template = $<HTMLTemplateElement>('#card-template');
  const more = $<HTMLButtonElement>('#more');
  const count = $<HTMLOutputElement>('#count');
  const title = $<HTMLElement>('#results-title');
  const legend = $<HTMLElement>('#legend');
  const empty = $<HTMLElement>('#empty');
  const error = $<HTMLElement>('#error');
  const semanticOff = $<HTMLElement>('#semantic-off');
  const browsePage = Number(form.dataset['browsePage']);
  const mode = form.dataset['searchMode'] === 'two-speed' ? 'two-speed' : 'single';
  const total = Number(form.dataset['total']);

  let controller: AbortController | null = null;
  let timers: number[] = [];
  let offset = 0;

  const params = (): URLSearchParams => {
    const p = new URLSearchParams();
    const data = new FormData(form);
    for (const key of ['q', 'type', 'author', 'source']) {
      const v = String(data.get(key) ?? '').trim();
      if (v) p.set(key, v);
    }
    return p;
  };

  const newCard = (post: SearchResultDto) =>
    fillCard(template.content.firstElementChild!.cloneNode(true) as HTMLElement, post);

  const render = (data: Data, q: string, filtered: boolean, append: boolean) => {
    const cards = data.results.map(newCard);
    if (append) grid.append(...cards);
    else grid.replaceChildren(...cards);
    const searching = q !== '';
    const shown = grid.children.length;
    title.textContent = searching ? 'Más relevantes primero' : 'Guardados más recientes';
    title.hidden = shown === 0;
    // Browsing with filters has no total from the API: count what is loaded, "+" while more pages exist.
    count.textContent = searching
      ? `${shown} ${shown === 1 ? 'resultado' : 'resultados'}`
      : filtered
        ? `${shown}${data.hasMore ? '+' : ''} con estos filtros`
        : `${total.toLocaleString('es-AR')} guardados`;
    legend.hidden = !searching || shown === 0;
    semanticOff.hidden = data.semanticAvailable !== false;
    empty.hidden = shown > 0;
    $<HTMLElement>('#empty-title').textContent = q ? `No hay resultados para «${q}»` : 'No hay guardados con estos filtros';
    error.hidden = true;
    more.hidden = searching || !data.hasMore;
  };

  async function run(opts: { append?: boolean; mode?: 'fast' | 'full' } = {}) {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const p = params();
    const q = p.get('q') ?? '';
    history.replaceState(null, '', p.size ? `?${p}` : location.pathname);
    if (!opts.append) offset = 0;
    if (opts.append) p.set('offset', String(offset));
    if (opts.mode === 'fast') p.set('mode', 'fast');
    form.setAttribute('aria-busy', 'true');
    more.disabled = true;
    try {
      const res = await fetch(`/api/search?${p}`, { signal: current.signal });
      const body = (await res.json()) as SearchResponse;
      if (!body.ok) throw new Error(body.error);
      const filtered = ['type', 'author', 'source'].some((k) => p.has(k));
      render(body.data, q, filtered, opts.append ?? false);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      error.hidden = false;
      empty.hidden = true;
    } finally {
      // A newer request owns the busy state once this one was aborted.
      if (!current.signal.aborted) {
        form.removeAttribute('aria-busy');
        more.disabled = false;
      }
    }
  }

  const schedule = (now = false) => {
    timers.forEach(clearTimeout);
    timers = [];
    if (now) return void run();
    if (mode === 'two-speed') {
      timers.push(window.setTimeout(() => run({ mode: 'fast' }), DEBOUNCE_MS.fast));
      timers.push(window.setTimeout(() => run({ mode: 'full' }), DEBOUNCE_MS.full));
    } else {
      timers.push(window.setTimeout(() => run(), DEBOUNCE_MS.single));
    }
  };

  input.addEventListener('input', () => schedule());
  form.addEventListener('submit', (e) => { e.preventDefault(); schedule(true); });
  form.addEventListener('change', (e) => { if (e.target !== input) schedule(true); });
  // The author field filters on change (pick from the list or leave the field).
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) { input.value = ''; schedule(true); }
  });

  more.addEventListener('click', () => {
    offset += browsePage;
    void run({ append: true });
  });

  grid.addEventListener('click', async (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    const card = button.closest<HTMLElement>('.card')!;
    const remove = $<HTMLButtonElement>('.remove', card);
    const confirm = $<HTMLElement>('.confirm', card);
    const action = button.dataset['action'];
    if (action === 'remove') {
      remove.hidden = true;
      confirm.hidden = false;
      $<HTMLButtonElement>('.no', confirm).focus();
    } else if (action === 'cancel') {
      confirm.hidden = true;
      remove.hidden = false;
      remove.focus();
    } else if (action === 'confirm') {
      button.disabled = true;
      const res = await fetch(`/api/posts/${encodeURIComponent(card.dataset['id']!)}`, { method: 'DELETE' });
      if (res.status === 204 || res.status === 404) {
        card.classList.add('removing');
        card.addEventListener('transitionend', () => card.remove(), { once: true });
        window.setTimeout(() => card.remove(), 300); // reduced motion: no transitionend guarantee
      } else {
        button.disabled = false;
        button.textContent = 'No se pudo. Reintentar';
      }
    }
  });

  // Excerpts rendered on the server for browsing carry no markers; searching on load replaces them.
  if (input.value.trim()) schedule(true);
}
