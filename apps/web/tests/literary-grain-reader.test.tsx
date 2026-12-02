import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProfileRelationWindow } from '../src/features/pages/views';
import {
  literaryDirection,
  literaryGrainExample,
  literaryIds,
  literaryStatement,
} from '../src/features/catalogue/literary-reader/examples';
import { subjectVisitReturn } from '../src/features/pages/subject-visit-navigation';

test('Contents and Editions retain only their own exact native page, order, returns and recovery', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/subjects/series/title/contents' });
  const globals: Record<string, unknown> = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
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
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { createRoot } = await import('react-dom/client');
  const { LiteraryReaderEntry } = await import('../src/features/catalogue/literary-reader/entry');
  const { m } = await import('../src/paraglide/messages.js');
  const memberInput = literaryGrainExample();
  const firstMember = memberInput.windows[0]!;
  const firstRow = firstMember.rows[0] as Record<string, any>;
  const secondAssertion = {
    ...firstRow.assertion,
    id: 'membership-occurrence-two',
    qualifiers: [
      {
        property: { id: 'schema:position', data_type: 'string' },
        value: { type: 'value', content: '上巻・02b' },
      },
    ],
  };
  const membersSecond: ProfileRelationWindow = {
    ...firstMember,
    node: 'members-second',
    next: 'member-page-two',
    rows: [firstRow, { ...firstRow, statement: secondAssertion.id, assertion: secondAssertion }],
  };
  const membersFirst: ProfileRelationWindow = {
    ...firstMember,
    node: 'members-first',
    next: 'member-page-one',
    rows: [firstRow],
  };
  const editionAssertion = literaryStatement('schema:exampleOfWork', literaryIds.series);
  const editionInverse: ProfileRelationWindow = {
    ...firstMember,
    node: 'edition-inverse',
    property: 'schema:exampleOfWork',
    direction: 'inverse',
    rows: [
      {
        subject: literaryIds.edition,
        property: 'schema:exampleOfWork',
        statement: editionAssertion.id,
        assertion: editionAssertion,
        label: 'Harbour edition',
        type: 'bf:Instance',
        related: {},
        summary: { id: literaryIds.edition, type: 'bf:Instance', label: { value: 'Harbour edition', language: 'en' } },
      },
    ],
  };
  const editionForwardAssertion = literaryStatement('schema:exampleOfWork', literaryIds.edition);
  const editionForward: ProfileRelationWindow = {
    ...firstMember,
    node: 'edition-forward',
    property: 'schema:exampleOfWork',
    direction: 'forward',
    rows: [
      {
        target: literaryIds.edition,
        statement: editionForwardAssertion,
        label: 'Harbour edition',
        type: 'bf:Instance',
        related: {},
        summary: { id: literaryIds.edition, type: 'bf:Instance', label: { value: 'Harbour edition', language: 'en' } },
      },
    ],
  };
  const memberWindows = [membersFirst, membersSecond];
  const editionWindows = [editionInverse, editionForward];
  const base = {
    ...memberInput,
    windows: [...memberWindows, ...editionWindows],
    directions: [...memberInput.directions!, literaryDirection('schema:exampleOfWork', 'forward')],
  };
  let input: ReturnType<typeof literaryGrainExample> & {
    continuation?: { node: string; cursor: string };
    selectedNode?: string;
    selectedStreamProperty?: string;
    selectedStreamDirection?: 'forward' | 'inverse';
    realm?: string;
  } = base;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const render = () =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <LiteraryReaderEntry {...input} />
        </QueryClientProvider>,
      ),
    );
  try {
    await render();
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-stream-node]')].map((node) => node.dataset.streamNode),
    ).toEqual(['members-first', 'members-second']);
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-stream-node]')].map((node) => {
        const url = new URL(node.querySelector('a')!.href);
        return [
          url.searchParams.get('node'),
          url.searchParams.get('streamProperty'),
          url.searchParams.get('streamDirection'),
        ];
      }),
    ).toEqual([
      ['members-first', 'wdt:P179', 'inverse'],
      ['members-second', 'wdt:P179', 'inverse'],
    ]);
    expect(host.querySelectorAll('[data-slot="literary-window"]')).toHaveLength(1);
    const memberRows = host.querySelectorAll<HTMLElement>(
      '[data-slot="literary-window"][data-node="members-first"] > ul > li[data-statement-id]',
    );
    expect([...memberRows].map((row) => row.textContent)).toEqual([expect.stringContaining('上巻・02a')]);
    expect(host.querySelector('[data-stream-node="edition-forward"]')).toBeNull();
    expect(host.querySelector('[data-property="rezics:crossMediaCounterpart"]')).toBeNull();
    input = { ...base, source: {}, view: 'editions' };
    await render();
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-stream-node]')].map((node) => node.dataset.streamNode),
    ).toEqual(['edition-inverse', 'edition-forward']);
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-slot="literary-window"]')].map((node) => node.dataset.node),
    ).toEqual(['edition-inverse']);
    input = {
      ...input,
      source: {},
      locale: 'ja',
      selectedNode: 'edition-inverse',
      selectedStreamProperty: 'schema:exampleOfWork',
      selectedStreamDirection: 'inverse',
      continuation: { node: 'edition-inverse', cursor: 'edition page + 2' },
    };
    await render();
    const books = new URL(host.querySelector<HTMLAnchorElement>('footer a[href*="/books/"]')!.href);
    expect(books.pathname).toBe(`/ja/books/${input.work.id}/read`);
    expect(books.searchParams.get('view')).toBe('catalogues');
    const editionReturn = books.searchParams.get('workReturn');
    expect(subjectVisitReturn(editionReturn, 'ja')).toBe(editionReturn);
    const editionAddress = new URL(editionReturn!, books.origin);
    expect(editionAddress.pathname).toMatch(/\/editions$/);
    expect(editionAddress.hash).toBe('#literary-reader');
    expect(Object.fromEntries(editionAddress.searchParams)).toMatchObject({
      node: 'edition-inverse',
      streamProperty: 'schema:exampleOfWork',
      streamDirection: 'inverse',
      cursor: 'edition page + 2',
    });
    input = { ...base, source: {}, view: 'overview' };
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    expect(host.querySelector('[data-stream-node]')).toBeNull();
    const overviewDestinations = [
      ...host.querySelectorAll<HTMLAnchorElement>('[data-slot="literary-overview-destinations"] a'),
    ].map((link) => new URL(link.href));
    expect(overviewDestinations.map((url) => url.pathname.split('/').at(-1))).toEqual([
      'contents',
      'editions',
      'relations',
    ]);
    expect(overviewDestinations.every((url) => !url.searchParams.has('node') && !url.searchParams.has('cursor'))).toBe(
      true,
    );

    input = {
      ...base,
      source: {},
      view: 'contents',
      realm: literaryIds.author,
      selectedNode: 'members-second',
      selectedStreamProperty: 'wdt:P179',
      selectedStreamDirection: 'inverse',
      continuation: { node: 'members-second', cursor: 'current-member-cursor' },
    };
    await render();
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-slot="literary-window"]')].map((node) => node.dataset.node),
    ).toEqual(['members-second']);
    const selectedRows = host.querySelectorAll<HTMLElement>(
      '[data-slot="literary-window"][data-node="members-second"] > ul > li[data-statement-id]',
    );
    expect([...selectedRows].map((row) => row.textContent)).toEqual([
      expect.stringContaining('上巻・02a'),
      expect.stringContaining('上巻・02b'),
    ]);
    const chosen = host.querySelector<HTMLAnchorElement>('[data-stream-node="members-second"] > a')!;
    const chosenUrl = new URL(chosen.href);
    expect(chosenUrl.searchParams.get('node')).toBe('members-second');
    expect(chosenUrl.searchParams.get('streamProperty')).toBe('wdt:P179');
    expect(chosenUrl.searchParams.get('streamDirection')).toBe('inverse');
    expect(chosenUrl.searchParams.get('cursor')).toBe('current-member-cursor');
    const otherStream = new URL(host.querySelector<HTMLAnchorElement>('[data-stream-node="members-first"] > a')!.href);
    expect(otherStream.searchParams.has('cursor')).toBe(false);

    const next = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((link) => {
      const url = new URL(link.href);
      return url.searchParams.get('cursor') === 'member-page-two';
    })!;
    const nextUrl = new URL(next.href);
    expect(nextUrl.searchParams.get('node')).toBe('members-second');
    expect(nextUrl.searchParams.get('streamProperty')).toBe('wdt:P179');
    expect(nextUrl.searchParams.get('streamDirection')).toBe('inverse');
    const destination = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((link) => {
      const url = new URL(link.href);
      return url.pathname.includes(literaryIds.member) && url.searchParams.has('via');
    })!;
    const returnAddress = new URL(destination.href).searchParams.get('via')!;
    expect(subjectVisitReturn(returnAddress, 'en')).toBe(returnAddress);
    const returned = new URL(returnAddress, 'https://site.test');
    expect(returned.pathname).toContain('/contents');
    expect(returned.searchParams.get('realm')).toBe(literaryIds.author);
    expect(returned.searchParams.get('node')).toBe('members-second');
    expect(returned.searchParams.get('streamProperty')).toBe('wdt:P179');
    expect(returned.searchParams.get('streamDirection')).toBe('inverse');
    expect(returned.searchParams.get('cursor')).toBe('current-member-cursor');

    input = { ...input, source: {}, windows: [{ ...membersSecond, status: 503 }] };
    await render();
    const failed = host.querySelector<HTMLElement>('[data-slot="literary-window"][data-node="members-second"]')!;
    expect(failed.dataset.direction).toBe('inverse');
    expect(failed.querySelector('[data-state="unavailable"]')).not.toBeNull();
    const failedAddresses = [...failed.querySelectorAll<HTMLAnchorElement>('a')].map((link) => new URL(link.href));
    expect(
      failedAddresses.some(
        (url) =>
          url.searchParams.get('node') === 'members-second' &&
          url.searchParams.get('streamProperty') === 'wdt:P179' &&
          url.searchParams.get('streamDirection') === 'inverse' &&
          url.searchParams.get('cursor') === 'current-member-cursor',
      ),
    ).toBe(true);
    expect(
      failedAddresses.some(
        (url) =>
          url.searchParams.get('node') === 'members-second' &&
          url.searchParams.get('streamProperty') === 'wdt:P179' &&
          url.searchParams.get('streamDirection') === 'inverse' &&
          !url.searchParams.has('cursor'),
      ),
    ).toBe(true);

    failed.querySelector<HTMLAnchorElement>('a')!.focus();
    input = { ...input, source: {}, windows: [membersFirst, editionInverse] };
    await render();
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    expect(window.document.activeElement?.id).toBe('literary-reader-title');
    expect(host.textContent).toContain(m.literary_grain_stream_missing({}, { locale: 'en' }));
    expect(
      new URL(host.querySelector<HTMLAnchorElement>('footer a[href*="/books/"]')!.href).searchParams.has('workReturn'),
    ).toBe(false);
    const recovery = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((link) =>
      link.textContent?.includes('Read the current Subject again'),
    )!;
    const recoveryUrl = new URL(recovery.href);
    expect(recoveryUrl.searchParams.has('node')).toBe(false);
    expect(recoveryUrl.searchParams.has('cursor')).toBe(false);
    const unrelated = window.document.createElement('button');
    window.document.body.append(unrelated);
    unrelated.focus();
    await render();
    expect(window.document.activeElement).toBe(unrelated);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
