import { installDomGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  literaryGrainExample,
  literaryGrainRow,
  literaryIds,
} from '../src/features/catalogue/literary-reader/examples';
import { defaultReader, type Reader } from '../src/subject/reader';

test('mounted work, series and edition use supplied grain, authors, directed order, sources and retiring page bounds', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/subjects/series/title/contents' });
  const nativeRead = mock(() => Promise.reject(new Error('unexpected native read')));
  const globals: Record<string, unknown> = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  globals.fetch = nativeRead;
  for (const key of [
    'navigator',
    'HTMLElement',
    'Element',
    'Node',
    'DocumentFragment',
    'MutationObserver',
    'ResizeObserver',
  ])
    globals[key] = Reflect.get(window, key);
  const restoreDomGlobals = installDomGlobals(globals);
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { createRoot } = await import('react-dom/client');
  const { LiteraryReaderEntry } = await import('../src/features/catalogue/literary-reader/entry');
  const { m } = await import('../src/paraglide/messages.js');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  let input: ReturnType<typeof literaryGrainExample> & { reader?: Reader; compactContents?: boolean } =
    literaryGrainExample();
  const occurrence = structuredClone(literaryGrainRow(input.windows[0]!.rows[0]));
  occurrence.statement = occurrence.assertion.id = 'later-occurrence';
  const spoiler = {
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+2', unit: '1' } },
  } as const;
  occurrence.assertion.qualifiers.push(spoiler);
  input.windows[0]!.rows.push(occurrence);
  const render = () =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <LiteraryReaderEntry {...input} />
        </QueryClientProvider>,
      ),
    );
  const fresh = async (type: Parameters<typeof literaryGrainExample>[0], view = 'overview') => {
    input = { ...literaryGrainExample(type), view };
    await render();
  };
  try {
    await render();
    expect(host.querySelector('[data-type="schema:BookSeries"]')?.textContent).toBe('book series');
    expect(host.querySelectorAll('[data-slot="literary-window"] li[data-statement-id]')).toHaveLength(1);
    expect(host.textContent).toContain('上巻・02a');
    expect(host.textContent).not.toContain('999');
    const member = host.querySelector<HTMLAnchorElement>(
      '[data-slot="literary-window"] li[data-statement-id] a[href*="via="]',
    )!;
    expect(member.href).toContain(literaryIds.member);
    expect(new URL(member.href).searchParams.get('via')).toContain('#literary-reader');
    const next = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((node) =>
      new URL(node.href).searchParams.has('cursor'),
    )!;
    expect(new URL(next.href).searchParams.get('cursor')).toBe(input.windows[0]!.next!);
    expect(host.querySelector('details summary')?.textContent).toBe(m.subject_sources());
    expect(host.querySelector('details a')?.getAttribute('href')).toBe('https://bgm.tv/subject/1');
    await act(async () => member.focus());
    const currentWindow = host.querySelector('[data-slot="literary-window"]');
    input = { ...input, reader: { spoilerLevel: 2, suitability: 'show' } };
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBe(currentWindow);
    expect(host.querySelector('[data-slot="literary-window"] li[data-statement-id] a[href*="via="]')).toBe(member);
    expect(
      [...host.querySelectorAll('[data-slot="literary-window"] li[data-statement-id]')].map((row) =>
        row.getAttribute('data-statement-id'),
      ),
    ).toEqual([literaryGrainRow(input.windows[0]!.rows[0]).statement, 'later-occurrence']);
    input = { ...input, reader: { suitability: 'show', spoilerLevel: 2 } };
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBe(currentWindow);
    expect(window.document.activeElement).toBe(member);
    input = { ...input, locale: 'ja' };
    await render();
    expect(host.textContent).toContain(m.literary_reader_stale({}, { locale: 'ja' }));
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    expect(window.document.activeElement?.id).toBe('literary-reader-title');
    input = { ...input, locale: 'en' };
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    // Identical member titles retain separate assertions, destinations and controls across the fold.
    input = { ...literaryGrainExample(), compactContents: true };
    const members = input.windows[0]!;
    const first = literaryGrainRow(members.rows[0]);
    members.rows = Array.from({ length: 10 }, (_, index) => {
      const other = structuredClone(first);
      other.statement = other.assertion.id = `other-member-${index}`;
      return other;
    });
    await render();
    const volumeRows = () => host.querySelectorAll('[data-slot="volume-contents"]');
    expect(volumeRows()).toHaveLength(8);
    const volume = volumeRows()[0]!;
    expect(volume.closest('li')?.textContent).toContain('上巻・02a');
    expect(volume.querySelector('a')?.textContent).toBe('Harbour work');
    expect(volume.querySelector('button')?.getAttribute('aria-label')).toContain('Harbour work');
    expect(volume.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    expect(volume.querySelector('details')).toBeNull();
    expect(volume.querySelector('a[data-slot="volume-cover"]')?.getAttribute('href')).toContain(literaryIds.member);
    const disclosure = () => host.querySelector<HTMLButtonElement>('[data-slot="native-contents-disclosure"] button')!;
    await act(async () => disclosure().click());
    expect(volumeRows()).toHaveLength(10);
    const last = volumeRows()[9]!.querySelector<HTMLAnchorElement>('a')!;
    const via = new URL(new URL(last.href).searchParams.get('via')!, 'https://site.test');
    expect(via.searchParams.get('focus')).toBe('members:other-member-9');
    await act(async () => disclosure().click());
    expect(volumeRows()).toHaveLength(8);
    expect(volumeRows()[0]).toBe(volume);
    await fresh('schema:Book');
    expect(host.textContent).toContain('Supplied author');
    expect(host.textContent).not.toContain('Harbour series');
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    expect(host.querySelector('[data-type="schema:Book"]')?.textContent).toBe('book');
    const editionsLink = host.querySelector<HTMLAnchorElement>('[data-slot="literary-overview-destinations"] a')!;
    expect(new URL(editionsLink.href).pathname).toContain('/editions');
    expect(new URL(editionsLink.href).searchParams.has('node')).toBe(false);
    expect(new URL(editionsLink.href).searchParams.has('cursor')).toBe(false);
    expect(host.querySelector('[data-property="schema:wordCount"] dd')?.textContent).toBe(m.subject_value_unknown());
    input = { ...input, source: {}, work: structuredClone(input.work) };
    input.work.statements['schema:author']![0]!.qualifiers.push(spoiler);
    await render();
    expect(host.textContent).not.toContain('Supplied author');
    input = { ...input, reader: { spoilerLevel: 2, suitability: 'show' } };
    await render();
    expect(host.textContent).toContain('Supplied author');
    const quantity = (property: string, amount: string) => [
      {
        id: property,
        rank: 'normal',
        property: { id: property, data_type: 'quantity' },
        value: { type: 'value', content: { amount, unit: '1' } },
        qualifiers: [],
        references: [],
      },
    ];
    input = {
      ...input,
      source: {},
      work: {
        ...input.work,
        statements: {
          ...input.work.statements,
          'schema:wordCount': quantity('schema:wordCount', '+1200001'),
        },
      },
    };
    await render();
    expect(host.querySelector('[data-property="schema:wordCount"] dd')?.textContent).toBe('+1200001');
    await fresh('schema:Book', 'contents');
    expect(host.textContent).toContain('Harbour series');
    expect(host.textContent).toContain('上巻・02a');
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    await fresh('schema:Book', 'editions');
    expect(host.querySelector('[data-slot="literary-window"] a')?.textContent).toBe('Harbour, 2nd edition');
    expect(host.textContent).not.toContain('Supplied author');
    await fresh('bf:Instance');
    input = {
      ...input,
      source: {},
      work: {
        ...input.work,
        statements: {
          ...input.work.statements,
          'schema:numberOfPages': quantity('schema:numberOfPages', '+392'),
        },
      },
    };
    await render();
    expect(host.querySelector('[data-property="schema:numberOfPages"] dd')?.textContent).toContain('392');
    expect(host.querySelector('[data-property="schema:wordCount"]')).toBeNull();
    expect(host.querySelector('[data-type="bf:Instance"]')?.textContent).toBe('edition');
    expect(host.textContent).toContain('Harbour work');
    expect(host.textContent).not.toContain('Supplied author');
    input = { ...input, source: {}, related: {} };
    await render();
    expect(host.textContent).toContain(m.literary_grain_withheld());
    expect(host.querySelectorAll(`a[href*="${literaryIds.member}"]`)).toHaveLength(0);
    input = { ...input, source: {}, work: { ...input.work, statements: {} } };
    await render();
    expect(host.textContent).toContain(m.literary_grain_mapping_missing());
    for (const status of [202, 403, 410, 503]) {
      input = literaryGrainExample();
      input.windows = [{ ...input.windows[0]!, status }];
      await render();
      expect(host.querySelectorAll('[data-slot="literary-window"] li[data-statement-id]')).toHaveLength(0);
      expect(host.querySelector('[data-slot="literary-window"] [data-state]')?.getAttribute('data-state')).toBe(
        status === 202 ? 'preparing' : status === 403 ? 'withheld' : 'unavailable',
      );
    }
    // An old Overview row address remains explicit after the row moves to its detail destination.
    window.history.replaceState(null, '', '/en/subjects/series/title?focus=members%3Aremoved-row');
    await fresh('schema:BookSeries');
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    expect(host.textContent).toContain(m.literary_visit_currentness());
    const outside = window.document.createElement('button');
    outside.textContent = 'Elsewhere';
    window.document.body.append(outside);
    outside.focus();
    input = { ...input, source: {} };
    await render();
    expect(window.document.activeElement).toBe(outside);
    outside.remove();
    window.history.replaceState(null, '', '/en/subjects/series/title/contents');
    const original = literaryGrainExample();
    input = original;
    await render();
    input = literaryGrainExample('schema:Book');
    await render();
    input = original;
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    for (const replacement of [
      { spoilerLevel: 1, suitability: 'blur' },
      { spoilerLevel: 0, suitability: 'show' },
    ] satisfies Reader[]) {
      await fresh('schema:Book');
      input = { ...input, reader: { ...defaultReader } };
      await render();
      expect(host.textContent).toContain('Supplied author');
      input = { ...input, reader: replacement };
      await render();
      input = { ...input, reader: { ...defaultReader } };
      await render();
      expect(host.textContent).toContain(m.literary_reader_stale());
      expect(host.textContent).not.toContain('Supplied author');
    }
    expect(nativeRead).toHaveBeenCalledTimes(0);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    window.happyDOM.abort();
    restoreDomGlobals();
  }
});
