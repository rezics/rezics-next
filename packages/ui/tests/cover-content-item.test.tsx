import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { dirname, join } from 'node:path';
import { ReadingDisclosureScope, type CoverSummary } from '@rezics/ui/cover';
import { renderToStaticMarkup } from 'react-dom/server';
import { CoverCard, CoverGrid, CoverRow, type CoverCardLink } from '@rezics/ui/cover-card';

const subject = { id: 'book', title: 'A book with supplied title', types: ['schema:Book'] };
const cover = { subject, cover: null, src: () => '' };

const RouterLink: CoverCardLink = ({ href, children, ...props }) =>
  createElement('a', { href, ...props, 'data-router-link': 'true' }, children);

const qualifiedCredit = (
  <ul>
    <li>
      Adapted from <a href="/sources/book">Source book</a>
    </li>
    <li>
      Writer: <a href="/credits/writer">A. Author</a>
    </li>
    <li>
      Character: <a href="/credits/character">Mira</a>
    </li>
  </ul>
);

test('a translated grid title gives its route the supplied name without absorbing independent links', () => {
  const html = renderToStaticMarkup(
    <CoverGrid ratio="2:3" density="small">
      <CoverCard
        href="/works/book"
        link={RouterLink}
        title="A translated book"
        titleLang="ja"
        linkLabel="Continue A translated book"
        cover={cover}
        secondary={<a href="/people/author">Author</a>}
        status={{ label: 'Reading', href: '/library/book' }}
        menuEntries={[{ type: 'item', label: 'Remove', onSelect() {} }]}
      />
    </CoverGrid>,
  );

  const title = html.match(/<h3\b[^>]*>[\s\S]*?<\/h3>/)?.[0];
  expect(title).toContain('lang="ja"');
  expect(title).toContain('title="A translated book"');
  expect(title).toContain('aria-label="Continue A translated book"');
  expect(title).toContain('data-router-link="true"');
  expect(title).toMatch(/<a\b[^>]*>A translated book<\/a>/);
  expect([...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(([, href]) => href)).toEqual([
    '/works/book',
    '/people/author',
    '/library/book',
  ]);
  expect(html).toContain('aria-label="More actions for A translated book"');
});

test('a rail keeps the work link separate from attribution, selection and actions', () => {
  const html = renderToStaticMarkup(
    <CoverRow ratio="2:3" label="Continue">
      <CoverCard
        href="/works/credit"
        link={RouterLink}
        title="Qualified credit book"
        cover={cover}
        essentialCredit={qualifiedCredit}
        status={{ label: 'In library', href: '/library/credit' }}
        onSelect={() => {}}
        menuEntries={[{ type: 'item', label: 'Manage credit', onSelect() {} }]}
      />
    </CoverRow>,
  );
  expect(html).toContain('aria-label="Continue"');
  expect(html).toContain('tabindex="0"');
  expect(html).toMatch(/<a\b[^>]*href="\/works\/credit"[^>]*>Qualified credit book<\/a>/);
  expect(html).toContain('data-router-link="true"');
  const credit = html.match(/data-slot="cover-card-essential-credit"[^>]*>[\s\S]*?<\/ul>/)?.[0];
  expect(credit).toContain('Adapted from <a href="/sources/book">Source book</a>');
  expect(credit).toContain('Writer: <a href="/credits/writer">A. Author</a>');
  expect(credit).toContain('Character: <a href="/credits/character">Mira</a>');
  expect(html).toContain('href="/library/credit"');
  const checkbox = html.match(/<[^>]*role="checkbox"[^>]*>/)?.[0];
  expect(checkbox).toContain('aria-label="Qualified credit book"');
  expect(checkbox).toContain('aria-checked="false"');
  expect(checkbox).toContain('data-shelf-select="true"');
  expect(html).toContain('aria-label="More actions for Qualified credit book"');
});

test('selection and missing destinations keep authorship but never create a work link', () => {
  for (const selectable of [true, false]) {
    const html = renderToStaticMarkup(
      <CoverCard
        title="Qualified credit book"
        cover={cover}
        essentialCredit={qualifiedCredit}
        status={{ label: 'Reading' }}
        badge="2 new"
        {...(selectable ? { href: '/works/credit', selectable: true, selected: true } : {})}
      />,
    );
    expect(html).toContain('Qualified credit book');
    expect(html).toContain('href="/credits/writer"');
    expect(html).toContain('2 new');
    expect(html).toContain('>Reading</span>');
    expect(html).not.toContain('href="/works/credit"');
    expect(html).not.toMatch(/<a\b[^>]*data-slot="cover-card-title"/);
    expect(html.includes('aria-pressed="true"')).toBe(selectable);
  }
});

test('tile actions stay independent as reveals and late failures retire', async () => {
  const webTests = join(import.meta.dir, '../../../apps/web/tests');
  const { Window } = await import(Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', webTests))));
  const window = new Window({ url: 'https://fixture.test/', settings: { enableImageFileLoading: false } });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  Object.defineProperty(Object.getPrototypeOf(window.document.createElement('img')), 'complete', {
    configurable: true,
    get: () => false,
  });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  const calls: string[] = [];
  const src = (media: string) => `/media/${media}`;
  const view = (id: string, reading = 'first') => {
    const image: CoverSummary = {
      media: id,
      width: 500,
      height: 700,
      variants: [{ format: 'webp', width: 640 }],
      placeholder: { color: '#465c72', thumbhash: '' },
      focalPoint: null,
      credit: { rightsHolder: 'Supplied owner' },
      withheld: 'suitability',
    };
    return createElement(
      ReadingDisclosureScope.Provider,
      { value: reading },
      createElement(CoverCard, {
        href: `/works/${id}`,
        title: `Supplied ${id}`,
        cover: {
          subject: { ...subject, id, title: `Supplied ${id}` },
          cover: image,
          src,
          action: { label: 'Open supplied artwork', onActivate: () => calls.push('artwork') },
        },
        onClick: (event) => {
          event.preventDefault();
          calls.push('primary');
        },
        secondary: createElement('button', { type: 'button', onClick: () => calls.push('metadata') }, 'Open creator'),
        state: createElement('button', { type: 'button', onClick: () => calls.push('state') }, 'Continue'),
      }),
    );
  };
  const click = async (selector: string) =>
    act(async () => {
      const target = host.querySelector(selector);
      expect(target !== null, selector).toBe(true);
      target!.click();
    });
  try {
    await act(async () => root.render(view('a')));
    expect(host.querySelector('img')).toBeNull();
    await click('[data-slot="cover-card-title"]');
    await click('[data-slot="cover-card-secondary"] button');
    await click('[data-slot="cover-card-state-content"] button');
    await click('button[aria-label="Show cover"]');
    expect(host.querySelector('[data-slot="cover"]')?.getAttribute('data-state')).toBe('loading');
    await click('button[aria-label="Open supplied artwork"]');
    expect(calls).toEqual(['primary', 'metadata', 'state', 'artwork']);
    const first = host.querySelector('img')!;
    const propsKey = Object.getOwnPropertyNames(first).find((key) => key.startsWith('__reactProps$'))!;
    const staleFailure = (first as unknown as Record<string, { onError: () => void }>)[propsKey]!.onError;
    for (const id of ['b', 'a']) await act(async () => root.render(view(id)));
    expect(host.querySelector('img')).toBeNull();
    await click('button[aria-label="Show cover"]');
    await act(async () => staleFailure());
    expect(host.querySelector('[data-slot="cover"]')?.getAttribute('data-state')).toBe('loading');
    await act(async () => host.querySelector('img')!.dispatchEvent(new window.Event('error')));
    expect(host.querySelector('[data-slot="cover"]')?.getAttribute('data-state')).toBe('placeholder');
    expect(host.querySelector('button[aria-label="Open supplied artwork"]')).toBeNull();
    await act(async () => root.render(view('c')));
    expect(host.querySelector('[data-slot="cover"]')?.getAttribute('data-state')).toBe('withheld');
    await click('button[aria-label="Show cover"]');
    await act(async () => root.render(view('c', 'replacement-reading')));
    expect(host.querySelector('[data-slot="cover"]')?.getAttribute('data-state')).toBe('withheld');
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('[data-slot="cover-card-title"]')?.textContent).toBe('Supplied c');
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
