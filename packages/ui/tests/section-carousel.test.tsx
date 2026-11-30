import { expect, test } from 'bun:test';
import { dirname, join } from 'node:path';
import { act } from 'react';
import { SectionCarousel, type SectionCarouselPage } from '../src/components/section-carousel.tsx';

test('the section carousel pages at the keyboard edge, pauses on errors, and links its terminal card', async () => {
  const web = join(import.meta.dir, '../../../apps/web/tests');
  const { Window } = await import(Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', web))));
  const window = new Window();
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    getComputedStyle: window.getComputedStyle.bind(window),
    IntersectionObserver: window.IntersectionObserver,
    ResizeObserver: window.ResizeObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  let viewportWidth = 200;
  Object.defineProperties(window.HTMLElement.prototype, {
    offsetTop: { get: () => 0 },
    offsetHeight: { get: () => 100 },
    offsetWidth: {
      get(this: HTMLElement) {
        return this.dataset.slot === 'carousel-item' ? 100 : viewportWidth;
      },
    },
    offsetLeft: {
      get(this: HTMLElement) {
        return this.dataset.slot === 'carousel-item' ? Array.from(this.parentElement!.children).indexOf(this) * 100 : 0;
      },
    },
  });
  window.document.head.innerHTML = '<style>[data-slot=carousel-item] { margin-right: 0px; }</style>';
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const requests: { cursor: string; limit: number; signal: AbortSignal }[] = [];
  let pending: {
    resolve: (page: SectionCarouselPage<string>) => void;
    reject: (error: Error) => void;
  };
  const render = (title: string, items: string[], nextCursor: string | null) =>
    root.render(
      <SectionCarousel
        key={title}
        title={title}
        href="/zones/demo/all"
        initialPage={{ items, nextCursor }}
        getItemKey={(item) => item}
        renderItem={(item) => <a href={'/works/' + item}>{item}</a>}
        loadPage={(cursor, { limit, signal }) => {
          requests.push({ cursor, limit, signal });
          return new Promise((resolve, reject) => {
            pending = { resolve, reject };
          });
        }}
        labels={{ previous: 'Previous', next: 'Next', viewAll: 'View all', retry: 'Retry', loadMore: 'Load more' }}
      />,
    );
  const respond = (items: string[], nextCursor: string | null) =>
    act(async () => pending.resolve({ items, nextCursor }));
  const sendKey = (target: Element, key: string) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const forward = (returnToEdge = false) =>
    act(async () => {
      const link = host.querySelector('[data-slot="carousel-item"] a')!;
      if (returnToEdge) expect(sendKey(link, 'ArrowLeft')).toBe(true);
      for (let step = 0; step < 5; step++) expect(sendKey(link, 'ArrowRight')).toBe(true);
    });
  const click = (label: string) =>
    act(async () => [...host.querySelectorAll('button')].find((button) => button.textContent === label)!.click());
  const cards = () => [...host.querySelectorAll('[data-slot="carousel-item"] a')].map((link) => link.textContent);
  const cursors = () => requests.map(({ cursor }) => cursor);
  const endLink = () =>
    host.querySelector<HTMLAnchorElement>('[data-slot="carousel-item"]:last-child a[aria-label="View all"]');

  try {
    await act(async () => render('Games', ['a', 'b', 'c'], 'first'));
    expect(cursors()).toEqual([]);
    await forward();
    await forward(true);
    expect(cursors()).toEqual(['first']);

    await respond(['b', 'd', 'e'], 'second');
    expect(cards()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cursors()).toEqual(['first']);
    await forward();
    expect(cursors()).toEqual(['first', 'second']);
    await respond(['e', 'f'], 'failure');
    expect(cards()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    await forward();
    await act(async () => pending.reject(new Error('Offline')));
    await forward(true);
    expect(cursors()).toEqual(['first', 'second', 'failure']);
    expect(endLink()).toBeNull();
    await click('Retry');
    expect(cursors()).toEqual(['first', 'second', 'failure', 'failure']);
    await respond(['g'], null);
    expect(cards()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', '…']);
    const link = endLink()!;
    expect(link.getAttribute('href')).toBe(host.querySelector('h2 a')?.getAttribute('href'));
    link.focus();
    expect(window.document.activeElement).toBe(link);
    expect(sendKey(link, 'Enter')).toBe(false);

    viewportWidth = 6000;
    await act(async () =>
      render(
        'Applications',
        Array.from({ length: 49 }, (_, index) => String(index)),
        'near-cap',
      ),
    );
    expect(requests.at(-1)).toMatchObject({ cursor: 'near-cap', limit: 1 });
    await respond(['48', '49', '50'], 'past-cap');
    expect(cards()).toHaveLength(51);
    expect(cards().slice(-2)).toEqual(['49', '…']);
    expect(cursors()).not.toContain('past-cap');

    await act(async () => render('Books', ['a'], 'duplicate'));
    await respond(['a'], 'advance');
    expect(cursors()).not.toContain('advance');
    await click('Load more');
    expect(cursors().at(-1)).toBe('advance');
    await respond(['b'], 'duplicate');
    expect(cards()).toEqual(['a', 'b', '…']);
    expect(cursors().filter((cursor) => cursor === 'duplicate')).toHaveLength(1);

    await act(async () => render('Other collection', ['a'], 'cancel'));
    const request = requests.at(-1)!;
    expect(request.cursor).toBe('cancel');
    await act(async () => root.unmount());
    expect(request.signal.aborted).toBe(true);
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
