import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { act, startTransition, StrictMode, Suspense, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient, withPlatformClosedRecognition } from '@rezics/client';
import { Window } from 'happy-dom';
import * as start from '../.storybook/react-start';
import {
  createIllustrativeBookBody,
  createIllustrativeHostedBook,
  illustrativeBookResponse,
  illustrativeBookCursor,
  illustrativeBookLastCursor,
  illustrativeChapterCount,
  illustrativeChapterTitle,
  illustrativeBookIds as ids,
  illustrativePublication,
} from '../src/books/reader/illustrative-source';
import { createBookContentsNavigation } from '../src/books/reader/contents-navigation';
import { createReadingTree } from '../src/books/reader/reading-tree';
import { contentsExample } from '../src/stories/book/reader/reader-contents-source';
import { createBookReader } from '../src/books/reader/reader-state';
import { createHostedCatalogueApi } from '../src/books/reader/native-api';
import type { HostedDiscoveryPage } from '../src/books/reader/discovery';
import { decodeHostedBookDocument, readHostedBook } from '../src/books/reader/native-mapper';
import type {
  BookAddress,
  BookChapterAddress,
  BookDocument,
  BookReadRequest,
  BookReadResult,
  HostedBookSource,
} from '../src/books/reader/source';

const window = new Window({ url: 'https://reader.test/en/', width: 390, height: 844 });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  NodeFilter: window.NodeFilter,
  ShadowRoot: window.ShadowRoot,
  scrollTo: window.scrollTo.bind(window),
});

const actualStart = await import('@tanstack/react-start');
const actualServer = await import('@tanstack/react-start/server');
mock.module('@tanstack/react-start', () => ({ ...actualStart, ...start }));
mock.module('@tanstack/react-start/server', () => ({ ...actualServer, ...start }));
mock.module('cloudflare:workers', () => ({ env: {} }));
const { createRoot } = await import('react-dom/client');
const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
const { HostedBookReader } = await import('../src/books/reader/hosted-book-reader');
const { NativeHostedBookReader } = await import('../src/books/reader/native-hosted-book-reader');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { bookDisplayStorageKey, parseBookDisplay } = await import('../src/books/reader/display-settings');
const { bookDisplayTabKey, secondBookDisplayKey } = await import('../src/books/reader/display-values');

let root: Root | undefined;
let host: HTMLElement;
let client: QueryClient;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  client?.clear();
  window.document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
  window.localStorage.removeItem(bookDisplayStorageKey);
  window.localStorage.removeItem(secondBookDisplayKey);
  window.sessionStorage.removeItem(bookDisplayTabKey);
});
afterAll(async () => {
  mock.module('@tanstack/react-start', () => actualStart);
  mock.module('@tanstack/react-start/server', () => actualServer);
  mock.restore();
  restoreDomGlobals();
  await window.happyDOM.close();
});

async function mount(
  source: HostedBookSource,
  address: BookAddress,
  extra: Partial<Parameters<typeof HostedBookReader>[0]> = {},
) {
  window.history.replaceState(null, '', 'https://reader.test/en/');
  setLocale('en', { reload: false });
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  const render = async (props: Partial<Parameters<typeof HostedBookReader>[0]> = {}) => {
    await act(async () =>
      root!.render(
        <StrictMode>
          <QueryClientProvider client={client}>
            <HostedBookReader
              address={address}
              source={source}
              readingIdentity={source}
              locale="en"
              {...extra}
              {...props}
            />
          </QueryClientProvider>
        </StrictMode>,
      ),
    );
    await settle();
  };
  await render();
  return render;
}
async function settle() {
  await act(async () => {
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  });
}
async function waitForReader<T>(read: () => T | null | undefined, label: string): Promise<T> {
  const deadline = performance.now() + 1_000;
  for (;;) {
    const value = read();
    if (value != null) return value;
    if (performance.now() >= deadline) throw new Error('Reader did not reach: ' + label);
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  }
}
function waitForChapter(text: string) {
  // The illustrative adapter still verifies bytes through asynchronous Web Crypto.
  return waitForReader(() => {
    const article = host.querySelector('article');
    return article?.textContent?.includes(text) ? article : null;
  }, text);
}
function waitForHeadingFocus() {
  return waitForReader(() => {
    const heading = host.querySelector('h1');
    return document.activeElement === heading ? heading : null;
  }, 'chapter heading focus');
}
function findReaderButton(label: string, exact = true) {
  return [...host.querySelectorAll<HTMLButtonElement>('button')].find((element) =>
    exact ? element.textContent === label : element.textContent?.startsWith(label),
  );
}
function button(label: string, exact = true) {
  const result = findReaderButton(label, exact);
  expect(result).toBeDefined();
  return result!;
}
function waitForReaderButton(label: string) {
  return waitForReader(() => findReaderButton(label), label);
}
async function click(element: HTMLElement) {
  await act(async () => {
    element.focus();
    element.click();
  });
  await settle();
}
function observed(source: HostedBookSource) {
  const read = mock(source.read);
  return { ...source, read };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

test('the contents page owns one chapter outline in its reading canvas', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const source = observed(book.source);
  await mount(source, book.contents(ids.nested), {
    hrefForAddress: (address) => (address.kind === 'chapter' ? '/en/selected-chapter' : undefined),
  });
  const outlines = host.querySelectorAll('[data-slot="book-outline"]');
  expect(outlines).toHaveLength(1);
  const content = host.querySelector('[data-slot="reading-content"]');
  expect(content?.contains(outlines[0]!)).toBe(true);
  const link = content?.querySelector<HTMLAnchorElement>('a[href="/en/selected-chapter"]');
  expect(link).not.toBeNull();
  await click(link!);
  await waitForChapter('The keeper opened the eastern shutters.');
});

test('the story route protects previews and distinguishes two visits to the same passage', async () => {
  const { GamebookContents } = await import('../src/narrata/contents/tabs');
  const { StoryRoute } = await import('../src/narrata/contents/route');
  const { hostedBookAddressHref } = await import('../src/books/reader/address');
  const book = createIllustrativeHostedBook('nested', true);
  const href = hostedBookAddressHref(await book.harborChapter(), 'en');
  const revisit = mock((_step: number) => {});
  const offer = { id: 'quay', label: 'Follow the tide', target: ids.harbor };
  const scene = { id: ids.first, title: 'The signal desk', href: hostedBookAddressHref(await book.chapter(), 'en') };
  const renderContents =
    (revealed: boolean, canRevisit = true) =>
    (address: ReturnType<typeof book.contents>, chapters: ReactNode) => (
      <GamebookContents
        address={address}
        locale="en"
        route={
          <StoryRoute
            locale="en"
            steps={[
              { ...scene, step: 4, choices: [{ id: 'wait', label: 'Wait until dawn', taken: true, target: scene.id }] },
              { ...scene, step: 9, choices: [offer] },
            ]}
            currentStep={9}
            canRevisit={canRevisit}
            busy={false}
            onRevisit={revisit}
            revealedNodes={new Map([[ids.harbor, { id: ids.harbor, title: 'A hidden harbor', href, choices: [] }]])}
            revealed={revealed}
            onReveal={() => {}}
            onExpand={() => {}}
          />
        }
      >
        {chapters}
      </GamebookContents>
    );
  const render = await mount(book.source, book.contents(), { renderContents: renderContents(false) });
  const route = () => host.querySelector<HTMLElement>('[data-slot="story-route"]')!;
  expect(route().textContent).not.toContain('A hidden harbor');
  expect(route().querySelector('a')).toBeNull();
  await render({ renderContents: renderContents(true) });
  const link = route().querySelector<HTMLAnchorElement>('a')!;
  expect(link.getAttribute('href')).toBe(href);
  expect(link.target).toBe('_blank');
  expect(revisit).not.toHaveBeenCalled();
  const visits = [...route().querySelectorAll('button')].filter((node) => node.textContent?.includes(scene.title));
  expect(visits).toHaveLength(2);
  await click(visits[0]!);
  await click(visits[1]!);
  expect(revisit.mock.calls).toEqual([[4], [9]]);
  await render({ renderContents: renderContents(false, false) });
  expect(visits[0]!.disabled).toBe(true);
  expect(visits[1]!.disabled).toBe(false);
  const exact = { ...book.contents(ids.nested), selection: (await book.chapter(true)).selection };
  await render({ address: exact, renderContents: renderContents(false) });
  await waitForReader(() => host.querySelector('[data-slot="book-outline"]'), 'chapter return');
  expect(route().closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(true);
  expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Chapters');
});

test('offline reading keeps local text and display while the live session and navigation are unavailable', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const source = observed(book.source);
  await mount(source, chapter, { credentialMode: 'offline-public' });
  const body = await waitForChapter('The keeper opened the eastern shutters.');
  const reads = source.read.mock.calls.length;
  expect(host.querySelector('[data-slot="book-outline"]')).toBeNull();
  expect(host.querySelector('[data-slot="chapter-steps"], [data-slot="chapter-footer"] :is(a,button)')).toBeNull();
  await act(async () => {
    client.setQueryData(['session'], { state: 'unavailable', subject: null, csrfToken: null });
  });
  await settle();
  expect(host.querySelector('article.book-reading-display')).toBe(body);
  expect(source.read.mock.calls).toHaveLength(reads);
});

test.each(['an unknown current release', 'offline reading'] as const)(
  'omits the earlier published version note for %s',
  async (condition) => {
    const book = createIllustrativeHostedBook('moved');
    const chapter = await book.chapter();
    const offline = condition === 'offline reading';
    const source: HostedBookSource = {
      ...book.source,
      async read(request, signal) {
        const result = await book.source.read(request, signal);
        if (result.state !== 'ready') return result;
        const { currentReleaseRevisionId, ...page } = result.page;
        expect(currentReleaseRevisionId).toBe(ids.currentRelease);
        return offline ? result : { ...result, page };
      },
    };
    await mount(source, chapter, offline ? { credentialMode: 'offline-public' } : {});
    await waitForChapter('The keeper opened the eastern shutters.');
    expect(host.querySelector('h1')?.hasAttribute('aria-describedby')).toBe(false);
  },
);

test('opening contents publishes one complete outline update', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const navigation = createBookContentsNavigation();
  const states: { opened: boolean; ready: boolean }[] = [];
  const unsubscribe = navigation.outline.subscribe(() => {
    const { root, opened } = navigation.outline.getSnapshot();
    states.push({ opened, ready: navigation.outline.branch(root)?.state === 'ready' });
  });
  try {
    await mount(book.source, book.contents(), { contentsNavigation: navigation });
    expect(states).toEqual([{ opened: true, ready: true }]);
  } finally {
    unsubscribe();
  }
});

test('retiring contents reveals the cleared window and generation together', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const navigation = createBookContentsNavigation();
  const address = book.contents();
  navigation.observe(address);
  navigation.stage(book.contents(ids.part));
  let observed: { generation: number; window: ReturnType<typeof navigation.getSnapshot> } | undefined;
  const unsubscribe = navigation.outline.subscribe(() => {
    observed = { generation: navigation.generation(), window: navigation.getSnapshot() };
  });
  navigation.retire();
  unsubscribe();
  expect(observed).toEqual({
    generation: 1,
    window: { current: null, predecessors: [], staged: null },
  });
});

test('retiring from an outline notification cannot republish the former contents page', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const navigation = createBookContentsNavigation();
  const reader = createBookReader(book.source, book.contents(), 'en', undefined, { contentsNavigation: navigation });
  const published = Promise.withResolvers<void>();
  const states: string[] = [];
  const unsubscribeReader = reader.subscribe(() => states.push(reader.getSnapshot().state));
  const unsubscribeOutline = navigation.outline.subscribe(() => {
    if (navigation.outline.getSnapshot().opened) {
      reader.retireBoundary();
      published.resolve();
    }
  });
  const disconnect = reader.connect();
  try {
    await published.promise;
    expect(reader.getSnapshot()).toMatchObject({ state: 'retired', page: null });
    expect(states).toEqual(['loading', 'retired']);
  } finally {
    unsubscribeOutline();
    unsubscribeReader();
    disconnect();
  }
});

test('revealing a root and a nested branch publishes only one loading state per action', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const root = book.contents();
  const part = book.contents(ids.part);
  const source = observed(book.source);
  const reader = createBookReader(source, chapter, 'en');
  const ready = Promise.withResolvers<void>();
  const stopReady = reader.subscribe(() => {
    if (reader.getSnapshot().state === 'ready') ready.resolve();
  });
  const disconnect = reader.connect();
  try {
    await ready.promise;
    for (const [address, open] of [
      [root, () => reader.openOutline(root)],
      [part, () => reader.toggleBranch(part)],
    ] as const) {
      const observed: unknown[] = [];
      const done = Promise.withResolvers<void>();
      const stop = reader.outline.subscribe(() => {
        const branch = reader.outline.branch(address.parentOccurrenceId);
        observed.push([reader.outline.getSnapshot().opened, branch?.expanded, branch?.state]);
        if (branch?.state === 'ready') done.resolve();
      });
      try {
        open();
        expect(observed).toEqual([[true, true, 'loading']]);
        await done.promise;
        expect(observed).toEqual([
          [true, true, 'loading'],
          [true, true, 'ready'],
        ]);
      } finally {
        stop();
      }
    }
    expect(source.read).toHaveBeenCalledTimes(3); // Exact chapter, root, and requested part only.
    expect(reader.getSnapshot().address).toEqual(chapter);
  } finally {
    stopReady();
    disconnect();
  }
});

test('nested expansion reads one bounded branch per activation and reused bodies keep exact operands', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const source = observed(book.source);
  await mount(source, book.contents());
  expect(source.read).toHaveBeenCalledTimes(1); // Strict Mode retires the first queued call.
  expect(host.textContent).toContain('Part I · The journey');
  expect(host.textContent).not.toContain('Dawn / 黎明');
  const part = button(`${m.book_reader_contents()} · Part I · The journey`);
  const composing = new window.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    isComposing: true,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    part.dispatchEvent(composing);
  });
  expect(composing.defaultPrevented).toBe(false);
  expect(part.getAttribute('aria-expanded')).toBe('false');
  expect(source.read).toHaveBeenCalledTimes(1);
  await click(part);
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(source.read.mock.calls[1]![0].address).toEqual(book.contents(ids.part));
  await click(button(`${m.book_reader_contents()} · The observatory`));
  expect(source.read).toHaveBeenCalledTimes(3);
  const first = await book.chapter();
  const reused = await book.chapter(true);
  expect(first.selection.body).toEqual(reused.selection.body);
  expect(first.selection.occurrenceId).not.toBe(reused.selection.occurrenceId);
  await click(button(`${m.book_reader_open_chapter()} · Dawn, an echo / 再読`));
  expect(source.read).toHaveBeenCalledTimes(4);
  expect(source.read.mock.calls[3]![0]).toEqual({ address: reused, locale: 'en', limit: 40, ancestorLimit: 24 });
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(host.querySelector('h1')?.textContent).toBe('Dawn, an echo / 再読');
  await waitForHeadingFocus();
  expect(host.querySelectorAll('[data-open-outline]')).toHaveLength(1);
  expect(host.querySelector('[data-slot="book-outline"]')).toBeNull();
  expect(client.isFetching()).toBe(0);
  await act(async () => book.replace());
  expect(host.querySelector('article')).toBeNull();
  await click(button(m.book_reader_retry()));
  expect(source.read.mock.calls.at(-1)![0].address).toEqual(reused);
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(host.querySelector('h1')?.textContent).toBe('Dawn, an echo / 再読');
});

async function chapterPage(source: HostedBookSource, address: BookChapterAddress) {
  const result = await source.read(
    { address, locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  if (result.state !== 'ready' || result.page.kind !== 'chapter') throw new Error('Expected an exact chapter');
  return result.page;
}

test('the chapter drawer opens the exact path and retries a sibling without replacing the reading position', async () => {
  const book = createIllustrativeHostedBook('nested', true);
  const languagePreference = { language: null, preferredLanguages: ['de', 'fr'] };
  const address = { ...(await book.chapter(true)), languagePreference };
  const source = observed(book.source);
  let checkpointCurrent!: () => boolean;
  await mount(source, address, {
    renderCheckpoint: (_page, current) => {
      checkpointCurrent = current;
      return null;
    },
  });
  const article = await waitForChapter('The keeper opened the eastern shutters.');
  const current = checkpointCurrent;
  const tree = createReadingTree(source, await chapterPage(book.source, address), 'en', current);
  expect(source.read).toHaveBeenCalledTimes(1);
  const close = tree.connect();
  try {
    await waitForReader(() => !tree.snapshot().loading || null, 'active chapter path');
    const levels = source.read.mock.calls.slice(1).map(([request]) => request);
    expect(levels.map((request) => request.around)).toEqual([ids.part, ids.nested, ids.reused]);
    for (const level of levels) {
      expect(level.address.languagePreference).toEqual(languagePreference);
      expect(level.outlineWindow).toBe(true);
    }
    const line = (id: string) => tree.snapshot().lines.find((item) => item.key === id);
    const selected = line(ids.reused);
    expect(selected?.path.map((row) => row.occurrenceId)).toEqual([ids.part, ids.nested]);
    if (selected?.kind !== 'row' || !('chapter' in selected.row)) throw new Error('Missing active chapter');
    expect(selected.row.chapter).toEqual(address);
    const branch = line(ids.secondPart);
    if (branch?.kind !== 'row') throw new Error('Missing sibling branch');
    source.read.mockRejectedValueOnce(new Error('Disconnected'));
    tree.toggle(branch.row);
    await waitForReader(
      () => tree.snapshot().lines.find((item) => item.kind === 'edge' && item.failed),
      'failed sibling',
    );
    const failed = source.read.mock.calls.at(-1)![0];
    expect(failed.address).toEqual({ ...book.contents(ids.secondPart), languagePreference });
    await tree.load(ids.secondPart, 'after', true);
    expect(source.read.mock.calls.at(-1)![0]).toEqual(failed);
    expect(line(ids.harbor)).toBeDefined();
    const reads = source.read.mock.calls.length;
    tree.toggle(selected.path[0]!);
    expect(line(ids.reused)).toBeUndefined();
    tree.toggle(selected.path[0]!);
    expect(line(ids.reused)).toBeDefined();
    expect(source.read).toHaveBeenCalledTimes(reads);
    expect(host.querySelector('article')).toBe(article);
    expect(checkpointCurrent).toBe(current);
    expect(current()).toBe(true);
  } finally {
    close();
  }
});

test('opening another contents branch does not rerender already revealed chapter rows', async () => {
  const book = createIllustrativeHostedBook('nested', true);
  let firstChapterRenders = 0;
  await mount(book.source, book.contents(), {
    hrefForAddress(address) {
      if (address.kind === 'chapter' && address.selection.occurrenceId === ids.first) firstChapterRenders++;
      return null;
    },
  });
  await click(await waitForReaderButton(`${m.book_reader_contents()} · Part I · The journey`));
  await click(await waitForReaderButton(`${m.book_reader_contents()} · The observatory`));
  await waitForReaderButton(`${m.book_reader_open_chapter()} · Dawn / 黎明`);
  expect(firstChapterRenders).toBeGreaterThan(0);
  const previous = firstChapterRenders;
  await click(
    button(
      `${m.book_reader_contents()} · Part II · The coast, the town, and the long way home / 海岸、町、そして帰り道`,
    ),
  );
  await waitForReaderButton(`${m.book_reader_open_chapter()} · The harbor at low water / 退潮後的港口`);
  expect(firstChapterRenders - previous).toBe(0);
});

test('two explicit sibling reads may settle out of order while one chapter remains open', async () => {
  const book = createIllustrativeHostedBook('nested', true);
  const source = observed(book.source);
  await mount(source, book.contents());
  const firstPart = await waitForReaderButton(`${m.book_reader_contents()} · Part I · The journey`);
  const part = deferred<BookReadResult>();
  const coast = deferred<BookReadResult>();
  source.read.mockImplementationOnce(() => part.promise).mockImplementationOnce(() => coast.promise);
  await click(firstPart);
  await click(
    button(
      `${m.book_reader_contents()} · Part II · The coast, the town, and the long way home / 海岸、町、そして帰り道`,
    ),
  );
  expect(source.read).toHaveBeenCalledTimes(3);
  const partRequest = source.read.mock.calls[1]!;
  const coastRequest = source.read.mock.calls[2]!;
  await act(async () => coast.resolve(await book.source.read(coastRequest[0], coastRequest[1])));
  await settle();
  await click(button(`${m.book_reader_open_chapter()} · The harbor at low water / 退潮後的港口`));
  const article = await waitForChapter('By noon the mud below the quay');
  await act(async () => part.resolve(await book.source.read(partRequest[0], partRequest[1])));
  await settle();
  expect(host.querySelector('article')).toBe(article);
  expect(host.querySelector('h1')?.textContent).toBe('The harbor at low water / 退潮後的港口');
  expect(host.querySelector('[data-slot="book-outline"]')).toBeNull();
  expect(source.read).toHaveBeenCalledTimes(4);
});

test('closing the chapter drawer cancels pending levels and ignores their late results', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await chapterPage(book.source, await book.chapter());
  const source = observed(book.source);
  const pending = deferred<BookReadResult>();
  source.read.mockImplementationOnce(() => pending.promise);
  const tree = createReadingTree(source, chapter, 'en', () => true);
  const changed = mock(() => {});
  const unsubscribe = tree.subscribe(changed);
  const close = tree.connect();
  const [request, signal] = source.read.mock.calls[0]!;
  const result = await book.source.read(request, new AbortController().signal);
  close();
  expect(signal.aborted).toBe(true);
  const notifications = changed.mock.calls.length;
  pending.resolve(result);
  await settle();
  expect(changed).toHaveBeenCalledTimes(notifications);
  unsubscribe();
});

test('duplicate-only and sparse branch pages append without refill or losing each occurrence origin', async () => {
  const book = createIllustrativeHostedBook('multiple-pages');
  const initial = await book.source.read(
    { address: book.contents(ids.nested), locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  const middle = await book.source.read(
    { address: book.contents(ids.nested, illustrativeBookCursor), locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  if (
    initial.state !== 'ready' ||
    initial.page.kind !== 'contents' ||
    middle.state !== 'ready' ||
    middle.page.kind !== 'contents'
  )
    throw new Error('Expected illustrative branch pages');
  const firstRows = initial.page.rows;
  const middleRows = middle.page.rows;
  const source = observed(book.source);
  const read: HostedBookSource['read'] = async (request, signal) => {
    const result = await book.source.read(request, signal);
    if (result.state !== 'ready' || result.page.kind !== 'contents') return result;
    const cursor = result.page.address.cursor;
    return {
      state: 'ready',
      page: {
        ...result.page,
        rows:
          cursor === illustrativeBookCursor
            ? firstRows
            : cursor === illustrativeBookLastCursor
              ? [...firstRows, ...middleRows]
              : result.page.rows,
      },
    };
  };
  source.read.mockImplementation(read);
  const navigate = mock((_address: BookAddress, _origin: BookAddress | null) => {});
  await mount(source, book.contents(ids.nested), { onNavigate: navigate });
  await click(button(m.book_reader_more()));
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(host.querySelectorAll('[data-occurrence]')).toHaveLength(1);
  expect(host.textContent).toContain('Dawn / 黎明');
  expect(host.textContent).not.toContain('Dawn, an echo / 再読');
  const late = deferred<BookReadResult>();
  source.read.mockImplementationOnce(() => late.promise);
  await click(button(m.book_reader_more()));
  const attempt = source.read.mock.calls.at(-1)!;
  const outside = document.createElement('button');
  document.body.append(outside);
  outside.focus();
  const result = await read(attempt[0], attempt[1]);
  await act(async () => late.resolve(result));
  await settle();
  expect(source.read).toHaveBeenCalledTimes(3);
  expect(host.querySelectorAll('[data-occurrence]')).toHaveLength(2);
  expect(document.activeElement).toBe(outside);
  expect(host.textContent).toContain(m.book_reader_level_end());
  expect(host.textContent).not.toContain(m.book_reader_more());
  await click(button(`${m.book_reader_open_chapter()} · Dawn / 黎明`));
  const first = await book.chapter();
  expect(navigate.mock.calls[0]?.[0]).toEqual(first);
  expect(navigate.mock.calls[0]?.[1]).toEqual({ ...book.contents(ids.nested), selection: first.selection });
});

test.each(['publication', 'locale', 'viewer', 'source'] as const)(
  '%s replacement retires every outline branch and late expansion focus',
  async (replacement) => {
    const book = createIllustrativeHostedBook();
    const source = observed(book.source);
    const contentsNavigation = createBookContentsNavigation();
    const render = await mount(source, book.contents(), { contentsNavigation });
    const pending = deferred<BookReadResult>();
    source.read.mockImplementationOnce(() => pending.promise);
    const part = button(`${m.book_reader_contents()} · Part I · The journey`);
    await click(part);
    const attempt = source.read.mock.calls.at(-1)!;
    const result = await book.source.read(attempt[0], attempt[1]);
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    const renderErrors = spyOn(console, 'error');
    try {
      if (replacement === 'viewer') {
        await act(async () =>
          client.setQueryData(['session'], { state: 'signed-in', subject: 'other', csrfToken: 'new' }),
        );
      } else if (replacement === 'locale') {
        window.history.replaceState(null, '', 'https://reader.test/fr/');
        setLocale('fr', { reload: false });
        await render({ locale: 'fr' });
      } else if (replacement === 'publication') {
        await render({
          address: {
            ...book.contents(),
            publication: { ...illustrativePublication, releaseRevisionId: 'another-release' },
          },
        });
      } else {
        const fresh = createIllustrativeHostedBook();
        await render({ source: fresh.source, readingIdentity: fresh });
      }
      expect(
        renderErrors.mock.calls.filter(([message]) => String(message).includes('Cannot update a component')),
      ).toEqual([]);
    } finally {
      renderErrors.mockRestore();
    }
    expect(attempt[1].aborted).toBe(true);
    await act(async () => pending.resolve(result));
    await settle();
    expect(contentsNavigation.outline.branch(ids.part)).toBeUndefined();
    expect(host.querySelector(`[data-occurrence="${ids.nested}"]`)).toBeNull();
    expect(document.activeElement).toBe(outside);
  },
);

test('sparse continuation, failure and retry retain the opaque cursor and the selected exact return', async () => {
  const book = createIllustrativeHostedBook('failed-page');
  const chapter = await book.chapter();
  const source = observed(book.source);
  const address = { ...book.contents(ids.nested), selection: chapter.selection };
  await mount(source, address);
  expect(host.textContent).toContain(m.book_reader_empty());
  expect(host.textContent).not.toContain(m.book_reader_level_end());
  await click(button(m.book_reader_more()));
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain(m.book_reader_unavailable());
  expect(host.textContent).not.toContain('Dawn, an echo / 再読');
  const operand = source.read.mock.calls[1]![0];
  expect(operand.address).toEqual({ ...address, cursor: illustrativeBookCursor });
  await click(button(m.book_reader_retry()));
  expect(source.read).toHaveBeenCalledTimes(3);
  expect(source.read.mock.calls[2]![0]).toEqual(operand);
  expect(host.textContent).toContain('Dawn, an echo / 再読');
  expect(host.textContent).toContain(m.book_reader_level_end());
  await click(button(m.book_reader_return_chapter()));
  expect(source.read.mock.calls[3]![0].address).toEqual(chapter);
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(host.querySelector('[data-open-outline]')).not.toBeNull();
});

test('host-supplied canonical links remain native links with independent occurrence addresses', async () => {
  const book = createIllustrativeHostedBook();
  const source = observed(book.source);
  const hrefForAddress = (address: BookAddress) =>
    address.kind === 'chapter' ? `/illustrative-exact/${address.selection.occurrenceId}` : null;
  await mount(source, book.contents(ids.nested), { hrefForAddress });
  const first = host.querySelector<HTMLAnchorElement>(`a[href="/illustrative-exact/${ids.first}"]`)!;
  const reused = host.querySelector<HTMLAnchorElement>(`a[href="/illustrative-exact/${ids.reused}"]`)!;
  expect(first).not.toBeNull();
  expect(reused).not.toBeNull();
  expect(first.closest('button')).toBeNull();
  let prevented: boolean | undefined;
  const capture = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', capture);
  try {
    await act(async () =>
      first.dispatchEvent(new window.MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true })),
    );
    expect(prevented).toBe(false);
    expect(source.read).toHaveBeenCalledTimes(1);
    await click(reused);
    expect(prevented).toBe(true);
    expect(source.read).toHaveBeenCalledTimes(2);
    expect(source.read.mock.calls[1]![0].address).toEqual(await book.chapter(true));
  } finally {
    document.removeEventListener('click', capture);
  }
});

test('a moved occurrence keeps its frozen body while current ancestors change; neighbours distinguish end and unavailable', async () => {
  const book = createIllustrativeHostedBook('moved');
  const address = await book.chapter();
  const source = observed(book.source);
  await mount(source, address);
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(source.read.mock.calls[0]![0].address).toEqual(address);
  const chapter = await chapterPage(book.source, address);
  expect(chapter.ancestors.map((row) => row.occurrenceId)).toEqual([ids.part]);
  const tree = createReadingTree(source, chapter, 'en', () => true);
  const close = tree.connect();
  try {
    await waitForReader(() => !tree.snapshot().loading || null, 'earlier edition');
    const selected = tree.snapshot().lines.find((line) => line.key === ids.first);
    expect(selected?.path.map((row) => row.occurrenceId)).toEqual([ids.part, ids.nested]);
  } finally {
    close();
  }
  const steps = host.querySelector('[data-slot="chapter-steps"]')!;
  expect(steps.querySelector(`button[aria-label="${m.book_reader_previous()}"]`)?.hasAttribute('disabled')).toBe(true);
  expect(steps.querySelector('button:not([disabled])')?.textContent).toContain(m.book_reader_next());

  const unavailable = createIllustrativeHostedBook('unavailable-navigation');
  await mountReplacement(unavailable.source, await unavailable.chapter());
  await waitForChapter('The keeper opened the eastern shutters.');
  const next = host.querySelector<HTMLButtonElement>(
    `[data-slot="chapter-steps"] button[aria-label="${m.book_reader_next()}"]`,
  );
  expect(next?.disabled).toBe(true);
  expect(host.textContent).not.toContain(m.book_reader_last());
  expect(host.querySelector('article')).not.toBeNull();
});
async function mountReplacement(source: HostedBookSource, address: BookAddress) {
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <HostedBookReader address={address} source={source} readingIdentity={source} locale="en" />
      </QueryClientProvider>,
    ),
  );
  await settle();
}

test('keyboard navigation mirrors RTL, ignores selection and editable controls, and focuses the new chapter', async () => {
  const book = createIllustrativeHostedBook();
  const source = observed(book.source);
  source.read.mockImplementation(async (request, signal) => {
    const result = await book.source.read(request, signal);
    return result.state === 'ready' && result.page.kind === 'chapter'
      ? { ...result, page: { ...result.page, direction: 'rtl' } }
      : result;
  });
  await mount(source, await book.chapter());
  const article = await waitForChapter('The keeper opened the eastern shutters.');
  const key = async (target: Element, key: string, options: KeyboardEventInit = {}) => {
    await act(async () =>
      target.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })),
    );
    await settle();
  };
  const input = document.createElement('input');
  article.append(input);
  await key(input, 'ArrowLeft');
  const spoiler = article.querySelector<HTMLElement>('button.document-spoiler')!;
  spoiler.focus();
  await key(spoiler, 'ArrowLeft');

  // A focused Reader settings disclosure must not change the chapter or swallow the key.
  const summary = host.querySelector('summary')!;
  expect(summary).not.toBeNull();
  summary.focus();
  const disclosureKey = new window.KeyboardEvent('keydown', {
    key: 'ArrowLeft',
    bubbles: true,
    cancelable: true,
  });
  await act(async () => summary.dispatchEvent(disclosureKey));
  expect(disclosureKey.defaultPrevented).toBe(false);
  expect(document.activeElement).toBe(summary);
  expect(source.read).toHaveBeenCalledTimes(1);

  // An embedded ARIA tab list owns horizontal arrows, including events from its descendants.
  const tablist = document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  const tab = document.createElement('div');
  tab.setAttribute('role', 'tab');
  tab.tabIndex = 0;
  tablist.append(tab);
  article.append(tablist);
  tab.focus();
  await key(tab, 'ArrowLeft');
  expect(source.read).toHaveBeenCalledTimes(1);

  await key(article, 'ArrowLeft', { ctrlKey: true });
  await key(article, 'ArrowLeft', { isComposing: true });
  await key(article, 'ArrowLeft', { repeat: true });
  const range = document.createRange();
  range.selectNodeContents(article.querySelector('p')!);
  window.getSelection()!.addRange(range);
  await key(article, 'ArrowLeft');
  window.getSelection()!.removeAllRanges();
  await key(article, 'ArrowRight'); // Known beginning in RTL.
  expect(source.read).toHaveBeenCalledTimes(1);
  article.focus();
  await key(article, 'ArrowLeft');
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(source.read.mock.calls[1]![0].address).toEqual(await book.chapter(true));
  await waitForHeadingFocus();
  expect(host.querySelector('h1')?.textContent).toBe('Dawn, an echo / 再読');
});

test('replacement observations and session ABA remove body and rows; late results and focus cannot revive them', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const source = observed(book.source);
  const contentsNavigation = createBookContentsNavigation();
  contentsNavigation.observe(book.contents(ids.nested));
  contentsNavigation.observe(book.contents(ids.nested, illustrativeBookCursor));
  const render = await mount(source, chapter, { contentsNavigation });
  const late = deferred<BookReadResult>();
  source.read.mockImplementationOnce(() => late.promise);
  const result = await book.source.read(
    { address: book.contents(ids.nested), locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  await render({ address: book.contents(ids.nested) });
  expect(host.querySelector('article')).toBeNull();
  const outside = document.createElement('button');
  outside.textContent = 'Outside reading';
  document.body.append(outside);
  outside.focus();
  await act(async () => {
    book.replace();
    book.replace();
  });
  expect(host.textContent).toContain(m.book_reader_changed());
  expect(contentsNavigation.getSnapshot()).toEqual({ predecessors: [], current: null, staged: null });
  expect(source.read.mock.calls.at(-1)![1].aborted).toBe(true);
  await act(async () => late.resolve(result));
  await settle();
  expect(host.querySelector('[data-occurrence]')).toBeNull();
  expect(document.activeElement).toBe(outside);
  // Re-admit the same exact bytes after the old source observation is retired.
  // A separately generated illustrative document has different block IDs and a different hash.
  const fresh = observed(book.source);
  await render({ source: fresh, readingIdentity: fresh });
  expect(fresh.read.mock.calls.map(([request]) => request.address)).toEqual([chapter]);
  await waitForChapter('The keeper opened the eastern shutters.');
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-in', subject: 'other', csrfToken: 'other' });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  });
  expect(host.querySelector('article')).toBeNull();
  expect(host.textContent).toContain(m.book_reader_changed());
  expect(contentsNavigation.getSnapshot()).toEqual({ predecessors: [], current: null, staged: null });
});

test('locale, address, viewer and source replacements fence pending readings and preserve later focus', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const pending = deferred<BookReadResult>();
  const source = observed(book.source);
  source.read.mockImplementationOnce(() => pending.promise);
  const render = await mount(source, chapter);
  expect(host.querySelector('article')).toBeNull();
  const fresh = createIllustrativeHostedBook();
  window.history.replaceState(null, '', 'https://reader.test/fr/');
  setLocale('fr', { reload: false });
  await render({ source: fresh.source, readingIdentity: {}, locale: 'fr', address: await fresh.chapter(true) });
  expect(source.read.mock.calls[0]![1].aborted).toBe(true);
  const currentHeading = host.querySelector('h1');
  const old = await book.source.read(
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  await act(async () => pending.resolve(old));
  await settle();
  expect(host.querySelector('h1')).toBe(currentHeading);
  expect(currentHeading?.textContent).toBe('Dawn, an echo / 再読');
  expect(host.querySelector('section')?.lang).toBe('fr');
});

test('a progress owner rendering failure leaves exact reading available; all eight locales cover recovery', async () => {
  const book = createIllustrativeHostedBook();
  const report = console.error;
  console.error = () => {};
  try {
    await mount(book.source, await book.chapter(), {
      renderProgress: () => {
        throw new Error('Illustrative progress failure');
      },
    });
    await waitForChapter('The keeper opened the eastern shutters.');
    expect(host.textContent).toContain(m.book_reader_progress_unavailable());
  } finally {
    console.error = report;
  }
  for (const locale of ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const) {
    const options = { locale };
    for (const message of [
      m.book_reader_contents,
      m.book_reader_retry,
      m.book_reader_more,
      m.book_reader_changed,
      m.book_reader_unavailable,
      m.book_reader_navigation_unavailable,
      m.book_reader_selection_unavailable,
      m.book_reader_previous,
      m.book_reader_contents_recovery,
      m.book_reader_next,
      m.book_reader_open_books,
      m.book_reader_checkpoint_title,
      m.book_reader_checkpoint_save,
      m.book_reader_checkpoint_clear,
      m.book_reader_checkpoint_resume,
      m.book_reader_checkpoint_chapter_only,
      m.book_reader_tools,
      m.book_reader_library_progress,
      m.book_reader_checkpoint_none,
      m.book_reader_checkpoint_saved,
      m.book_reader_checkpoint_cleared,
      m.book_reader_checkpoint_uncertain,
      m.book_reader_checkpoint_withheld,
    ])
      expect(message({}, options).length).toBeGreaterThan(0);
  }
});

test.each(['nested', 'moved'] as const)(
  'installed generated operations keep %s structure body-free and open exact bytes once',
  async (state) => {
    const book = createIllustrativeHostedBook(state);
    const { api } = await book.ready;
    const urls: URL[] = [];
    const transport: typeof fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      urls.push(url);
      expect(request.headers.get('authorization')).toBe('Bearer prepared-viewer');
      expect(request.cache).toBe('no-store');
      expect(request.redirect).toBe('manual');
      return illustrativeBookResponse(api, url);
    };
    const native = createHostedCatalogueApi(
      createKernelClient('https://kernel.test', { fetch: transport }),
      'Bearer prepared-viewer',
      new AbortController().signal,
    );
    const chapter = await book.chapter();
    const request: BookReadRequest = { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 };
    const contents = await readHostedBook(
      native,
      {
        ...request,
        address: { ...book.contents(ids.nested), selection: chapter.selection },
      },
      'Native book',
      new AbortController().signal,
    );
    expect(contents.state === 'ready' && contents.page.kind === 'contents' && contents.page.selected?.state).toBe(
      state === 'moved' ? 'moved' : 'here',
    );
    expect(urls.filter((url) => /\/occurrences\/[^/]+(?:\/body)?$/.test(url.pathname))).toHaveLength(0);
    expect(
      urls
        .filter((url) => url.pathname.endsWith(`/occurrences/${ids.first}/metadata`))
        .map((url) => url.searchParams.get('revisionId')),
    ).toEqual(state === 'moved' ? [ids.release, ids.currentRelease] : [ids.release]);
    urls.length = 0;
    const result = await readHostedBook(native, request, 'Native book', new AbortController().signal);
    expect(result.state).toBe('ready');
    if (result.state !== 'ready' || result.page.kind !== 'chapter') throw new Error('Expected exact chapter');
    expect(result.page.address).toEqual(chapter);
    const exact = await api.resolve(ids.catalogue, ids.first, { kind: 'publication', revisionId: ids.release });
    if (exact.state !== 'ready' || !exact.value.document) throw new Error('Expected exact bytes');
    expect(result.page.body.document).toEqual(
      JSON.parse(Buffer.from(exact.value.document.canonicalBytes, 'base64').toString('utf8')),
    );
    expect(
      await decodeHostedBookDocument(
        { ...exact.value, document: { ...exact.value.document, canonicalBytes: btoa('{}') } },
        chapter.selection,
      ),
    ).toBeNull();
    expect(urls.filter((url) => /\/occurrences\/[^/]+$/.test(url.pathname))).toHaveLength(0);
    const bodyReads = urls.filter((url) => url.pathname.endsWith('/body'));
    expect(bodyReads.map((url) => [url.pathname, url.searchParams.get('revisionId')])).toEqual([
      [`/v1/hostedCatalogues/${ids.catalogue}/occurrences/${ids.first}/body`, ids.release],
    ]);
    expect(
      urls
        .filter((url) => url.pathname.endsWith(`/occurrences/${ids.first}/metadata`))
        .map((url) => url.searchParams.get('revisionId')),
    ).toEqual(state === 'moved' ? [ids.currentRelease] : []);
    expect(
      urls.filter((url) => url.pathname.endsWith('/navigation')).map((url) => url.searchParams.get('limit')),
    ).toEqual(['1', '1']);
    const partReads = urls.filter((url) => url.pathname.endsWith('/partPath'));
    expect(partReads.map((url) => [url.pathname, url.search])).toEqual([
      [
        `/v1/hostedCatalogues/${ids.catalogue}/occurrences/${state === 'moved' ? ids.part : ids.nested}/partPath`,
        `?revisionId=${state === 'moved' ? ids.currentRelease : ids.release}`,
      ],
    ]);
    expect(result.page.ancestors.map(({ occurrenceId }) => occurrenceId)).toEqual(
      state === 'moved' ? [ids.part] : [ids.part, ids.nested],
    );
    expect(
      urls.filter((url) => url.pathname.endsWith('/metadata')).every((url) => url.pathname.includes(ids.first)),
    ).toBe(true);
    expect(
      urls
        .filter((url) => !url.pathname.endsWith('/partPath'))
        .every((url) => url.searchParams.get('kind') === 'publication'),
    ).toBe(true);
    urls.length = 0;
    await native.children(ids.catalogue, {
      kind: 'publication',
      revisionId: ids.release,
      parentId: ids.nested,
      cursor: illustrativeBookCursor,
      limit: '20',
    });
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get('cursor')).toBe(illustrativeBookCursor);
    expect(urls[0]!.searchParams.get('revisionId')).toBe(illustrativePublication.releaseRevisionId);
  },
);

test('Book read decoders accept safe positions and strictly reject malformed wire responses', async () => {
  const { api } = await createIllustrativeHostedBook().ready;
  const result = await api.metadata(ids.catalogue, ids.first, { kind: 'publication' });
  if (result.state !== 'ready') throw new Error('Expected metadata');
  let response: unknown;
  const client = createKernelClient('https://kernel.test', { fetch: async () => Response.json(response) });
  const native = createHostedCatalogueApi(client, null, new AbortController().signal);
  const query = { kind: 'publication', revisionId: ids.release } as const;
  const { occurrence: _occurrence, ...revision } = result.value;
  for (const label of [undefined, '', 'Current opening', 'x'.repeat(512), null, 42, {}, 'x'.repeat(513)]) {
    response = { ...revision, ...(label === undefined ? {} : { title: label }) };
    expect((await native.catalogue(ids.catalogue, { ...query, includeTitle: '1' })).state).toBe(
      label === undefined || (typeof label === 'string' && label.length <= 512) ? 'ready' : 'unavailable',
    );
  }
  const summary = { kind: 'publication', includeTitle: '1', includeEstimates: '1' } as const;
  for (const estimates of [{ chapterCount: 1 }, { chapterCount: 1, wordCount: 0 }]) {
    response = { ...revision, estimates };
    expect(await native.catalogue(ids.catalogue, summary)).toEqual({ state: 'ready', value: response });
  }
  expect((await native.catalogue(ids.catalogue, { kind: 'publication' })).state).toBe('unavailable');
  expect((await native.catalogue(ids.catalogue, { ...summary, revisionId: ids.release })).state).toBe('unavailable');
  for (const estimates of [
    { chapterCount: 0 },
    { chapterCount: 1, characterCount: -1 },
    { chapterCount: 1, characterCount: Number.MAX_SAFE_INTEGER + 1 },
    { chapterCount: 1, wordCount: -1 },
    { chapterCount: 1, wordCount: 0.5 },
    { chapterCount: 1, words: 2 },
  ]) {
    response = { ...revision, estimates };
    expect((await native.catalogue(ids.catalogue, summary)).state).toBe('unavailable');
  }
  response = { ...revision, title: 'Current opening', extra: true };
  expect((await native.catalogue(ids.catalogue, query)).state).toBe('unavailable');
  response = { ...result.value, title: 'Point labels do not widen occurrence responses' };
  expect((await native.metadata(ids.catalogue, ids.first, query)).state).toBe('unavailable');
  response = { ...result.value, document: null, title: 'Point label' };
  expect((await native.resolve(ids.catalogue, ids.first, query)).state).toBe('unavailable');
  response = { ...revision, items: [], nextCursor: null, title: 'Point label' };
  expect((await native.children(ids.catalogue, query)).state).toBe('unavailable');
  expect((await native.navigate(ids.catalogue, ids.first, { ...query, direction: 'next' })).state).toBe('unavailable');
  // External decoder fixtures, not evidence of native large-Book acceptance.
  for (const position of [
    0,
    511,
    512,
    Number.MAX_SAFE_INTEGER,
    -1,
    0.5,
    Number.MAX_SAFE_INTEGER + 1,
    '512',
    null,
    {},
  ]) {
    const state = [0, 511, 512, Number.MAX_SAFE_INTEGER].includes(position as number) ? 'ready' : 'unavailable';
    const { occurrence: original, ...revision } = result.value;
    for (const occurrence of [
      { ...original, position },
      { ...original, position, kind: 'part', target: null },
      {
        occurrenceId: original.occurrenceId,
        parentId: original.parentId,
        position,
        kind: 'chapter',
        availability: 'unavailable',
      },
    ]) {
      response = { ...revision, occurrence };
      const metadata = await native.metadata(ids.catalogue, ids.first, query);
      expect(metadata.state).toBe(state);
      if (metadata.state === 'ready') expect(metadata.value.occurrence.position).toBe(position);
      response = { ...revision, occurrence, document: null };
      expect((await native.resolve(ids.catalogue, ids.first, query)).state).toBe(state);
      response = { ...revision, items: [occurrence], nextCursor: null };
      expect((await native.children(ids.catalogue, query)).state).toBe(state);
      expect((await native.navigate(ids.catalogue, ids.first, { ...query, direction: 'next' })).state).toBe(state);
    }
  }
  for (const payload of [
    { ...result.value, document: null },
    { ...result.value, occurrence: { ...result.value.occurrence, target: null } },
  ]) {
    response = payload;
    expect(await native.metadata(ids.catalogue, ids.first, { kind: 'publication' })).toEqual({ state: 'unavailable' });
  }
});

test('native mount does not invent host admission or call Content while the host is unavailable', async () => {
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const unavailable = { state: 'not-installed' as const };
  const book = createIllustrativeHostedBook();
  await act(async () =>
    root!.render(
      <NativeHostedBookReader
        address={book.contents()}
        locale="en"
        admission={{ getSnapshot: () => unavailable, subscribe: () => () => {} }}
      />,
    ),
  );
  await settle();
  expect(host.textContent).toContain(m.book_reader_not_installed({}, { locale: 'en' }));
  expect(host.querySelector('article')).toBeNull();
});

test('native host uses the admitted current title with frozen exact targets and rejects mismatched authority', async () => {
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const { parseHostedBookSearch } = await import('../src/books/reader/address');
  const book = createIllustrativeHostedBook('moved');
  const { api } = await book.ready;
  let title: string | undefined = 'The currently public opening';
  const estimates = { chapterCount: 3 };
  const catalogue = mock(async (...args: Parameters<typeof api.catalogue>) => {
    const result = await api.catalogue(...args);
    const label = args[1].revisionId ? 'Ignore a historical response label' : title;
    return result.state === 'ready'
      ? { ...result, value: { ...result.value, estimates, ...(label === undefined ? {} : { title: label }) } }
      : result;
  });
  const resolve = mock(api.resolve);
  const metadata = mock(api.metadata);
  const native = { ...api, catalogue, resolve, metadata };
  const visit = await observeHostedBookVisit(
    native,
    {
      catalogueId: ids.catalogue,
      locale: 'en',
      search: {
        release: ids.release,
        occurrence: ids.first,
        view: 'chapter',
        returnParent: ids.nested,
        returnCursor: illustrativeBookCursor,
      },
    },
    { kind: 'session', subject: ids.author },
    m.book_reader_title(),
  );
  expect(visit.state).toBe('ready');
  if (visit.state !== 'ready') throw new Error('Expected a native admitted visit');
  expect(visit.address).toEqual(await book.chapter());
  expect(visit.admission.viewer).toEqual({ kind: 'session', subject: ids.author });
  expect(visit.admission.currentReleaseRevisionId).toBe(ids.currentRelease);
  expect(visit.admission.currentStructureRevisionId).toBe(ids.currentStructure);
  expect(visit.admission.publicationTitle).toBe(title!);
  expect(visit.estimates).toBeUndefined();
  expect(visit.contentsReturn).toEqual({
    ...book.contents(ids.nested, illustrativeBookCursor),
    selection: (await book.chapter()).selection,
  });
  expect(catalogue.mock.calls.map((call) => call[1])).toEqual([
    { kind: 'publication', includeTitle: '1' },
    { kind: 'publication', revisionId: ids.release },
  ]);
  expect(resolve).not.toHaveBeenCalled();
  expect(metadata.mock.calls.map((call) => [call[1], call[2]])).toEqual([
    [ids.first, { kind: 'publication', revisionId: ids.release }],
  ]);
  // Library supplies no previous contents window. This chapter moved in the newer release.
  for (const cursor of [undefined, illustrativeBookCursor]) {
    const resumed = await observeHostedBookVisit(
      native,
      {
        catalogueId: ids.catalogue,
        locale: 'en',
        search: { release: ids.release, occurrence: ids.first, ...(cursor ? { returnCursor: cursor } : {}) },
      },
      visit.admission.viewer,
      m.book_reader_title(),
    );
    expect(resumed.state === 'ready' && resumed.contentsReturn).toEqual({
      ...book.contents(cursor ? null : ids.nested, cursor ?? null),
      selection: (await book.chapter()).selection,
    });
  }
  await mount(
    {
      ...book.source,
      read: (request, signal) => readHostedBook(api, request, visit.admission.publicationTitle, signal),
    },
    visit.address,
  );
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(host.querySelector('[data-slot="chapter-title"] span > bdi')?.textContent).toBe(title!);
  const current = await api.catalogue(ids.catalogue, { kind: 'publication' });
  if (current.state !== 'ready') throw new Error('Expected current publication');
  for (const refused of [
    { state: 'denied' as const },
    { ...current, value: { ...current.value, catalogueId: ids.author, title } },
    { ...current, value: { ...current.value, kind: 'structure' as const, title } },
    { ...current, value: { ...current.value, sourceRevisionId: null, title } },
  ]) {
    const deniedCatalogue = mock(async () => refused);
    metadata.mockClear();
    expect(
      await observeHostedBookVisit(
        { ...native, catalogue: deniedCatalogue },
        { catalogueId: ids.catalogue, locale: 'en', search: { release: ids.release, occurrence: ids.first } },
        { kind: 'anonymous' },
        m.book_reader_title(),
      ),
    ).toEqual({ state: refused.state === 'denied' ? 'denied' : 'unavailable' });
    expect(deniedCatalogue).toHaveBeenCalledTimes(1);
    expect(metadata).not.toHaveBeenCalled();
  }
  expect(parseHostedBookSearch({ kind: 'structure', authorization: 'untrusted', viewer: ids.author })).toEqual({});
  expect(() => parseHostedBookSearch({ release: 'not-an-id' })).toThrow();
  expect(() => parseHostedBookSearch({ cursor: 'x'.repeat(4097) })).toThrow();
  const translated = await observeHostedBookVisit(
    native,
    { catalogueId: ids.catalogue, locale: 'en', search: { view: 'contents', language: 'ja' } },
    { kind: 'anonymous' },
    m.book_reader_title(),
  );
  expect(translated.state === 'ready' && translated.estimates).toBeUndefined();
  expect(catalogue.mock.calls.at(-1)?.[1]).toEqual({ kind: 'publication', includeTitle: '1' });
  for (title of [undefined, '', 'x'.repeat(512)]) {
    for (const release of [undefined, ids.release]) {
      catalogue.mockClear();
      const rootVisit = await observeHostedBookVisit(
        native,
        { catalogueId: ids.catalogue, locale: 'ja', search: { release } },
        { kind: 'anonymous' },
        m.book_reader_title({}, { locale: 'ja' }),
      );
      expect(rootVisit.state === 'ready' && rootVisit.address.publication.releaseRevisionId).toBe(
        release ?? ids.currentRelease,
      );
      expect(rootVisit.state === 'ready' && rootVisit.admission.publicationTitle).toBe(
        title || m.book_reader_title({}, { locale: 'ja' }),
      );
      expect(rootVisit.state === 'ready' && rootVisit.estimates).toEqual(release ? undefined : estimates);
      expect(catalogue.mock.calls.map((call) => call[1])).toEqual([
        { kind: 'publication', includeTitle: '1', includeEstimates: '1' },
        ...(release ? [{ kind: 'publication', revisionId: release }] : []),
      ]);
    }
  }
});

test('canonical reader links preserve native occurrence, frozen release and bounded opaque return in all locales', async () => {
  const { hostedBookAddressHref, hostedBookSearch, parseHostedBookSearch } =
    await import('../src/books/reader/address');
  const { HostedBookReaderLink } = await import('../src/books/reader/link');
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter(true);
  const origin = book.contents(ids.nested, illustrativeBookCursor);
  const { locales } = await import('../src/paraglide/runtime.js');
  for (const locale of locales) {
    const href = hostedBookAddressHref(chapter, locale, origin);
    const url = new URL(href, 'https://reader.test');
    expect(url.pathname).toBe(`/${locale}/books/${ids.catalogue}/read`);
    expect(parseHostedBookSearch(Object.fromEntries(url.searchParams))).toEqual(hostedBookSearch(chapter, origin));
    expect(url.searchParams.get('returnCursor')).toBe(illustrativeBookCursor);
    expect(url.searchParams.get('occurrence')).toBe(ids.reused);
    expect(url.searchParams.get('release')).toBe(ids.release);
    expect(url.searchParams.get('bodyPost')).toBe(chapter.selection.body.postId);
    expect(url.searchParams.get('bodyRevision')).toBe(chapter.selection.body.revisionId);
    expect(url.searchParams.get('bodySha256')).toBe(chapter.selection.body.sha256);
  }
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(<HostedBookReaderLink catalogueId={ids.catalogue} releaseRevisionId={ids.release} locale="de" />),
  );
  expect(host.querySelector('a')?.getAttribute('href')).toBe(`/de/books/${ids.catalogue}/read?release=${ids.release}`);
});

test('interactive reading returns only to the exact local chapter and its originating contents window', async () => {
  const { hostedBookHref, hostedBookSearch, parseHostedBookSearch } = await import('../src/books/reader/address');
  const { narrataPlayHref } = await import('../src/narrata/book');
  const { parsePlaySearch } = await import('../src/narrata/play-route');
  const { freeReadingHref, playReadingLinks, trialReturnHref } = await import('../src/narrata/reading-address');
  const { withBookCatalogueReturn } = await import('../src/books/reader/catalogue-navigation');
  const book = createIllustrativeHostedBook();
  const origin = book.contents(ids.nested, illustrativeBookCursor);
  const selected = await book.chapter(true);
  const chapter = { ...selected, languagePreference: { language: 'fr', preferredLanguages: ['fr', 'en'] } };
  const reading = hostedBookSearch(chapter, origin);
  const href = withBookCatalogueReturn(narrataPlayHref(ids.catalogue, ids.release, 'fr', reading), {
    subjectId: ids.author,
    cursor: illustrativeBookLastCursor,
  });
  const play = new URL(href, 'https://reader.test');
  expect(play.pathname).toBe(`/fr/books/${ids.catalogue}/play`);
  const search = parsePlaySearch({
    ...Object.fromEntries(play.searchParams),
    workReturn: 'https://outside.test/private',
    blockId: 'private-paragraph',
    viewer: 'another reader',
  });
  const links = playReadingLinks(ids.catalogue, 'fr', search);
  const returns = (href: string) => {
    const target = new URL(href, 'https://reader.test');
    expect(target.pathname).toBe(`/fr/books/${ids.catalogue}/read`);
    for (const name of ['workReturn', 'blockId', 'viewer']) expect(target.searchParams.has(name)).toBe(false);
    return parseHostedBookSearch(Object.fromEntries(target.searchParams));
  };
  const chooser = { subject: ids.author, catalogueReturn: '1', catalogueCursor: illustrativeBookLastCursor };
  expect(returns(links.chapter!)).toEqual({ ...reading, ...chooser });
  const scope = { catalogueId: ids.catalogue, release: ids.release, locale: 'fr' as const, readerOrigin: search };
  const resume = new URL(trialReturnHref(scope, 'zh-Hans'), 'https://reader.test');
  expect(resume.pathname).toBe(play.pathname);
  const { returnCursor, ...originWithoutCursor } = reading;
  expect(returnCursor).toBe(illustrativeBookCursor);
  expect(Object.fromEntries(resume.searchParams)).toEqual({ ...originWithoutCursor, ...chooser, seek: 'chapter' });
  const current = hostedBookSearch(chapter);
  const admitted = hostedBookHref(ids.catalogue, 'fr', current);
  expect(returns(freeReadingHref(scope, admitted))).toEqual({ ...reading, ...chooser });
  const next = { ...current, occurrence: ids.first, language: 'zh-Hans' };
  expect(returns(freeReadingHref(scope, hostedBookHref(ids.catalogue, 'fr', next)))).toEqual({ ...next, ...chooser });
  const translated = { ...current, bodyRevision: ids.harborRevision, bodyLanguage: 'zh-Hans' };
  expect(returns(freeReadingHref(scope, hostedBookHref(ids.catalogue, 'fr', translated)))).toEqual({
    ...reading,
    ...translated,
    ...chooser,
  });
  const workReturn = '/fr/subjects/' + ids.author;
  const firstPage = parsePlaySearch({ release: ids.release, subject: ids.author, catalogueReturn: '1', workReturn });
  const viaWork = freeReadingHref({ ...scope, readerOrigin: firstPage }, admitted);
  expect(Object.fromEntries(new URL(viaWork, 'https://reader.test').searchParams)).toEqual({
    ...current,
    ...firstPage,
  });
  const viaContents = playReadingLinks(ids.catalogue, 'fr', firstPage).contents;
  expect(Object.fromEntries(new URL(viaContents, 'https://reader.test').searchParams)).toEqual({
    ...firstPage,
    view: 'contents',
  });
  const contents = returns(links.contents);
  expect(contents).toEqual({
    ...hostedBookSearch({ ...origin, selection: chapter.selection, languagePreference: chapter.languagePreference }),
    ...chooser,
  });
  const fromContents = playReadingLinks(ids.catalogue, 'fr', parsePlaySearch(contents));
  expect(fromContents.chapter).toBeNull();
  expect(returns(fromContents.contents)).toEqual(contents);
  expect(returns(freeReadingHref({ ...scope, readerOrigin: parsePlaySearch(contents) }, admitted))).toEqual({
    ...reading,
    ...chooser,
  });
  const direct = playReadingLinks(ids.catalogue, 'fr', parsePlaySearch({ release: ids.release }));
  expect(direct.chapter).toBeNull();
  expect(returns(direct.contents)).toEqual({ release: ids.release, view: 'contents' });
  expect(() => parsePlaySearch({ ...reading, bodySha256: undefined })).toThrow();
  expect(() => parsePlaySearch({})).toThrow();
});

test('interactive language changes and sign-in seek the original chapter in a fresh Contents window', async () => {
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const { hostedBookSearch, parseHostedBookSearch } = await import('../src/books/reader/address');
  const { parsePlaySearch } = await import('../src/narrata/play-route');
  const { renewPlayWindow, playReadingLinks, trialReturnHref } = await import('../src/narrata/reading-address');
  const book = createIllustrativeHostedBook('long-contents');
  const { api, exact } = await book.ready;
  const root = { kind: 'publication' as const, revisionId: ids.release, parentId: ids.nested, limit: '20' };
  const first = await api.children(ids.catalogue, root);
  if (first.state !== 'ready' || !first.value.nextCursor) throw new Error('Missing second page');
  const second = await api.children(ids.catalogue, { ...root, cursor: first.value.nextCursor });
  if (second.state !== 'ready') throw new Error('Missing chapter window');
  const occurrenceId = second.value.items[0]!.occurrenceId;
  const chapter = { ...(await book.chapter()), selection: { occurrenceId, body: exact } };
  const origin = parsePlaySearch({
    ...hostedBookSearch(chapter, book.contents(ids.nested, 'old-viewer')),
    language: 'en',
  });
  const scope = { catalogueId: ids.catalogue, release: ids.release, locale: 'en' as const, readerOrigin: origin };
  const signedIn = new URL(trialReturnHref(scope, 'en'), 'https://reader.test');
  for (const search of [
    parsePlaySearch({ ...renewPlayWindow(origin), language: 'fr' }),
    parsePlaySearch(Object.fromEntries(signedIn.searchParams)),
  ]) {
    const links = playReadingLinks(ids.catalogue, 'en', search);
    const children = mock(api.children);
    for (const link of [links.chapter!, links.contents]) {
      const returning = parseHostedBookSearch(Object.fromEntries(new URL(link, 'https://reader.test').searchParams));
      expect(returning.seek).toBe('chapter');
      expect(returning.cursor ?? returning.returnCursor).toBeUndefined();
      const visit = await observeHostedBookVisit(
        { ...api, children },
        { catalogueId: ids.catalogue, search: returning, locale: 'en' },
        search.language === 'fr' ? { kind: 'anonymous' } : { kind: 'session', subject: ids.author },
        'Book',
      );
      if (visit.state !== 'ready') throw new Error('Expected the same admitted chapter');
      const address = visit.address.kind === 'contents' ? visit.address : visit.contentsReturn!;
      expect(address).toMatchObject({
        parentOccurrenceId: ids.nested,
        cursor: first.value.nextCursor,
        selection: chapter.selection,
      });
      const result = await readHostedBook(
        { ...api, children },
        { address, locale: 'en', limit: 40, ancestorLimit: 24 },
        'Book',
        new AbortController().signal,
      );
      expect(result).toMatchObject({ state: 'ready', page: { kind: 'contents', selected: { state: 'here' } } });
    }
    expect(children.mock.calls[0]![1]).toMatchObject({ ...root, around: occurrenceId, language: search.language });
    expect(children.mock.calls.some(([, query]) => query.cursor === 'old-viewer')).toBe(false);
  }
});

test('chapter comments resume the title lookup at its last confirmed native cursor', async () => {
  const book = createIllustrativeHostedBook('multiple-pages');
  const cursors: (string | undefined)[] = [];
  const visits: string[] = [];
  await mount(book.source, await book.chapter(), {
    destinations: {
      bookHref: undefined,
      lookupScope: 'current edition',
      navigate: (href) => visits.push(href),
      chapter: async (_page, signal, cursor) => {
        signal.throwIfAborted();
        cursors.push(cursor);
        if (!cursor) return { state: 'preparing', next: 'first sparse window' };
        if (cursor === 'first sparse window') return { state: 'preparing', next: 'second sparse window' };
        if (cursors.length === 3) return { state: 'unavailable' };
        return { state: 'ready', href: '/record', commentsHref: '/record/discussion' };
      },
    },
  });
  const body = await waitForChapter('The keeper opened the eastern shutters.');
  expect(cursors).toEqual([]);
  await click(host.querySelector<HTMLButtonElement>('[data-chapter-action="heading"]')!);
  expect(host.textContent).toContain(m.book_reader_navigation_unavailable());
  expect(host.querySelector('article')).toBe(body);
  expect(visits).toEqual([]);
  await click(host.querySelector<HTMLElement>('[data-slot="chapter-tools"] summary')!);
  await click(button(m.book_reader_chapter_comments()));
  expect(cursors).toEqual([undefined, 'first sparse window', 'second sparse window', 'second sparse window']);
  expect(visits).toEqual(['/record/discussion']);
});

test('the chapter footer owns the only contents trigger and exact chapter links, while the toolbar keeps local adjustments', async () => {
  const { hostedBookAddressHref } = await import('../src/books/reader/address');
  const book = createIllustrativeHostedBook('multiple-pages');
  const chapter = await book.chapter(true);
  const origin = book.contents(ids.nested, illustrativeBookCursor);
  const source = observed(book.source);
  await mount(source, chapter, {
    hrefForAddress: (address, back) => hostedBookAddressHref(address, 'en', back),
    contentsReturn: origin,
    publicationActions: <a href="/en/interactive">Interactive reading</a>,
  });
  const body = await waitForChapter('The keeper opened the eastern shutters.');
  expect(host.querySelector('[role="tablist"]')).toBeNull();
  const toolbar = host.querySelector('[data-slot="reading-position"]')!;
  const tools = toolbar.querySelector<HTMLDetailsElement>('[data-slot="chapter-tools"]')!;
  expect(tools.open).toBe(false);
  await click(tools.querySelector('summary')!);
  expect(
    toolbar.querySelector('a[href*="view=contents"],[data-open-outline],[data-slot="chapter-title"] summary'),
  ).toBeNull();
  const triggers = host.querySelectorAll('[data-open-outline]');
  expect(triggers).toHaveLength(1);
  expect(triggers[0]?.closest('[data-slot="chapter-footer"]')).not.toBeNull();
  expect(triggers[0]?.textContent).toBe(m.book_reader_contents());
  const previous = host.querySelector<HTMLAnchorElement>('[data-slot="chapter-steps"] a')!;
  expect(previous.getAttribute('href')).toBe(hostedBookAddressHref(await book.chapter(), 'en', origin));
  const settings = toolbar.querySelector<HTMLDetailsElement>('[data-slot="book-display-settings"]')!;
  const summary = settings.querySelector('summary')!;
  await click(summary);
  const larger = settings.querySelector<HTMLButtonElement>(`[aria-label="${m.book_reader_display_larger()}"]`)!;
  await click(larger);
  await act(async () => {
    larger.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  });
  expect(settings.open).toBe(false);
  expect(document.activeElement).toBe(summary);
  expect(host.querySelector('article')).toBe(body);
  expect(body.dataset.size).toBe('19');
  expect(source.read).toHaveBeenCalledTimes(1);
  expect(host.querySelector('a[href="/en/interactive"]')).not.toBeNull();
  await act(async () => book.replace());
  await settle();
  expect(host.querySelector('a[href="/en/interactive"]')).toBeNull();
  expect(host.querySelector('article')).toBeNull();
  expect(host.querySelector('[data-slot="book-display-settings"]')).toBeNull();
});

test('locating chapter 8000 reads a sibling window directly, bounds retention and can seek back after eviction', async () => {
  const { source: fixture, address } = contentsExample('flat', [8000]);
  const chapter = await chapterPage(fixture, address);
  const source = observed(fixture);
  const tree = createReadingTree(source, chapter, 'zh-Hant', () => true);
  const visible = () => tree.snapshot().lines.some((line) => line.key === address.selection.occurrenceId);
  const close = tree.connect();
  try {
    await waitForReader(() => !tree.snapshot().loading || null, 'late chapter');
    expect(visible()).toBe(true);
    expect(source.read.mock.calls[0]![0]).toMatchObject({
      around: address.selection.occurrenceId,
      address: { kind: 'contents', cursor: null },
    });
    expect(source.read.mock.calls.length).toBeLessThanOrEqual(2);
    const anchor = tree.snapshot().lines[0]?.key;
    await tree.load(null, 'before');
    const first = tree.snapshot().lines[0]?.key;
    expect(first).not.toBe(anchor);
    expect(visible()).toBe(true);
    for (let i = 0; i < 12; i++) await tree.load(null, 'after');
    expect(tree.snapshot().lines.length).toBeLessThanOrEqual(9 * 20);
    expect(tree.snapshot().lines[0]?.key).not.toBe(first);
    expect(visible()).toBe(false);
    const reads = source.read.mock.calls.length;
    await tree.locate();
    expect(visible()).toBe(true);
    expect(source.read.mock.calls.length - reads).toBeLessThanOrEqual(2);
    expect(source.read.mock.calls.every(([request]) => request.address.kind === 'contents')).toBe(true);
  } finally {
    close();
  }
});

test('the default production route reads native contents and exact chapters, then rereads on browser Back and Forward', async () => {
  const { createRootRoute, createRouter, createMemoryHistory, Outlet, RouterProvider } =
    await import('@tanstack/react-router');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const { hostedBookHref } = await import('../src/books/reader/address');
  const workReturn = `/en/subjects/${ids.author}/the-observatory/editions?node=editions&streamProperty=schema%3AexampleOfWork&streamDirection=inverse&cursor=editions%2Fpage%3D2#literary-reader`;
  const actualVisit = { ...(await import('../src/books/reader/native-visit')) };
  const actualRead = { ...(await import('../src/books/reader/native-read')) };
  const book = createIllustrativeHostedBook('failed-page');
  const { api } = await book.ready;
  let title: string | undefined = 'The public opening';
  const pointReads: URL[] = [];
  const point = createHostedCatalogueApi(
    createKernelClient('https://kernel.test', {
      fetch: async (input) => {
        const url = new URL(String(input));
        pointReads.push(url);
        const result = await api.catalogue(ids.catalogue, { kind: 'publication' });
        if (result.state !== 'ready') throw new Error('Expected publication');
        return Response.json({
          ...result.value,
          ...(url.searchParams.get('includeTitle') === '1' && title !== undefined ? { title } : {}),
          ...(url.searchParams.get('includeEstimates') === '1' && title !== undefined
            ? { estimates: { chapterCount: 1, characterCount: 0 } }
            : {}),
        });
      },
    }),
    null,
    new AbortController().signal,
  );
  const sourceReads: BookReadRequest[] = [];
  const hostReads: unknown[] = [];
  mock.module('../src/books/reader/native-visit', () => ({
    readHostedBookVisit: async ({ data }: Parameters<typeof actualVisit.readHostedBookVisit>[0]) => {
      hostReads.push(data);
      return observeHostedBookVisit(
        { ...api, catalogue: point.catalogue },
        data,
        { kind: 'anonymous' },
        m.book_reader_title(),
      );
    },
  }));
  mock.module('../src/books/reader/native-read', () => ({
    ...actualRead,
    readNativeHostedBook: async ({ data }: Parameters<typeof actualRead.readNativeHostedBook>[0]) => {
      sourceReads.push(data.request);
      return readHostedBook(api, data.request, data.publicationTitle, new AbortController().signal);
    },
  }));
  const canonical = document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = 'https://reader.test/en/';
  document.head.append(canonical);
  const renderErrors = spyOn(console, 'error');
  try {
    const { Route } = await import('../src/routes/books_.$id.read');
    setLocale('en', { reload: false });
    window.history.replaceState(null, '', 'https://reader.test/en/');
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    const parent = createRootRoute({
      component: () => (
        <QueryClientProvider client={client}>
          <PageVisitBinding>
            <Outlet />
          </PageVisitBinding>
        </QueryClientProvider>
      ),
    });
    const child = Route.update({ getParentRoute: () => parent, path: '/books/$id/read', id: '/books/$id/read' });
    const history = createMemoryHistory({ initialEntries: [hostedBookHref(ids.catalogue, 'en', { workReturn })] });
    const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
    const router = createRouter({
      routeTree: parent.addChildren([child]),
      history,
      // This witness checks navigation, not the router’s visual pending dwell.
      defaultPendingMinMs: 0,
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      await router.load();
      root!.render(<RouterProvider router={router} />);
    });
    await settle();
    expect(host.textContent).toContain('Part I · The journey');
    expect(host.querySelector('h1')?.textContent).toBe(title!);
    const summary = '1 chapter · about 0 characters';
    expect(host.querySelector('h1')?.parentElement?.textContent).toContain(summary);
    expect(host.textContent).not.toContain(m.knowledge_current_open());
    const link = (text: string) => {
      const anchor = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((element) => element.textContent === text);
      expect(anchor).toBeDefined();
      return anchor!;
    };
    expect(link(m.literary_edition_compare_change()).getAttribute('href')).toBe(workReturn);
    await click(button(`${m.book_reader_contents()} · Part I · The journey`));
    await click(button(`${m.book_reader_contents()} · The observatory`));
    await click(button(m.book_reader_more()));
    expect(host.querySelector('article')).toBeNull();
    expect(host.textContent).toContain(m.book_reader_unavailable());
    await click(button(m.book_reader_retry()));
    const chapterLink = link(`${m.book_reader_open_chapter()} · Dawn, an echo / 再読`);
    expect(new URL(chapterLink.href).searchParams.get('returnParent')).toBe(ids.nested);
    expect(new URL(chapterLink.href).searchParams.get('returnCursor')).toBe(illustrativeBookCursor);
    expect(new URL(chapterLink.href).searchParams.get('workReturn')).toBe(workReturn);
    await click(chapterLink);
    await waitForChapter('The keeper opened the eastern shutters.');
    expect(host.textContent).not.toContain(summary);
    expect(link(m.literary_edition_compare_change()).getAttribute('href')).toBe(workReturn);
    expect(sourceReads.at(-1)?.address).toEqual(await book.chapter(true));
    await waitForHeadingFocus();
    const beforeBack = sourceReads.length;
    title = undefined;
    await act(async () => {
      history.back();
    });
    await settle();
    expect(sourceReads).toHaveLength(beforeBack + 1);
    expect(host.querySelector('h1')?.textContent).toBe(m.book_reader_title());
    expect(host.textContent).not.toContain(summary);
    title = 'A freshly admitted opening';
    expect(sourceReads.at(-1)?.address).toEqual(book.contents());
    expect(host.querySelector('article')).toBeNull();
    await act(async () => {
      history.forward();
    });
    await settle();
    expect(sourceReads).toHaveLength(beforeBack + 2);
    expect(host.querySelector('[data-slot="chapter-title"] span > bdi')?.textContent).toBe(title);
    expect(sourceReads.at(-1)?.address).toEqual(await book.chapter(true));
    const returned = host.querySelector<HTMLAnchorElement>('[data-slot="chapter-steps"] a')!;
    const target = new URL(returned.href).searchParams;
    expect(target.get('returnParent')).toBe(ids.nested);
    expect(target.get('returnCursor')).toBe(illustrativeBookCursor);
    expect(target.get('workReturn')).toBe(workReturn);
    expect(link(m.literary_edition_compare_change()).getAttribute('href')).toBe(workReturn);
    expect(hostReads).toHaveLength(sourceReads.length - 4); // Branch reads never replace route admission.
    expect(pointReads).toHaveLength(hostReads.length);
    expect(
      pointReads.every(
        (url) =>
          url.pathname === `/v1/hostedCatalogues/${ids.catalogue}` &&
          url.searchParams.get('kind') === 'publication' &&
          url.searchParams.get('includeTitle') === '1' &&
          !url.searchParams.has('revisionId'),
      ),
    ).toBe(true);
    expect(host.querySelector('[data-open-outline]')).not.toBeNull();
    expect(host.querySelector('[data-slot="book-outline"]')).toBeNull();
    expect(
      renderErrors.mock.calls.some(
        ([message, _updated, rendering]) =>
          typeof message === 'string' &&
          message.startsWith('Cannot update a component') &&
          rendering === 'BookOutlineView',
      ),
    ).toBe(false);
  } finally {
    renderErrors.mockRestore();
    canonical.remove();
    mock.module('../src/books/reader/native-visit', () => actualVisit);
    mock.module('../src/books/reader/native-read', () => actualRead);
  }
});

test('a localized exact Book visit keeps its original work window after chapter admission', async () => {
  const { HostedBookVisitView, hostedBookSearch, parseHostedBookSearch } = await import('../src/books/reader/route');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const actualRead = { ...(await import('../src/books/reader/native-read')) };
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const address = await book.chapter();
  const workReturn = `/en/subjects/${ids.author}/the-observatory/contents?node=series-works&cursor=volumes%2Fpage%3D2&focus=series-works%3A${ids.release}#literary-reader`;
  const input = {
    catalogueId: ids.catalogue,
    locale: 'ja',
    search: parseHostedBookSearch({ ...hostedBookSearch(address), workReturn }),
  } as const;
  const viewer = { kind: 'anonymous' } as const;
  const sourceRead = mock(async ({ data }: Parameters<typeof actualRead.readNativeHostedBook>[0]) =>
    readHostedBook(api, data.request, data.publicationTitle, new AbortController().signal),
  );
  mock.module('../src/books/reader/native-read', () => ({ ...actualRead, readNativeHostedBook: sourceRead }));
  try {
    window.history.replaceState(null, '', 'https://reader.test/ja/');
    setLocale('ja', { reload: false });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    const renderVisit = async (visit: Awaited<ReturnType<typeof observeHostedBookVisit>>) => {
      await act(async () =>
        root!.render(
          <QueryClientProvider client={client}>
            <PageVisitBinding>
              <HostedBookVisitView visit={visit} location={input} locale="ja" navigate={() => {}} reload={() => {}} />
            </PageVisitBinding>
          </QueryClientProvider>,
        ),
      );
    };
    const options = { locale: 'ja' } as const;
    const backLink = () =>
      [...host.querySelectorAll('a')].find((link) => link.textContent === m.publication_back({}, options));
    const metadata = mock(async () => ({ state: 'denied' as const }));
    const denied = await observeHostedBookVisit({ ...api, metadata }, input, viewer, m.book_reader_title({}, options));
    await renderVisit(denied);
    expect(metadata).toHaveBeenCalledWith(ids.catalogue, address.selection.occurrenceId, {
      kind: 'publication',
      revisionId: address.publication.releaseRevisionId,
      targetPostId: address.selection.body.postId,
      targetRevisionId: address.selection.body.revisionId,
      targetSha256: address.selection.body.sha256,
    });
    expect(host.textContent).toContain(m.book_reader_denied({}, options));
    expect(host.querySelector('article')).toBeNull();
    expect(backLink()).toBeUndefined();
    expect(sourceRead).not.toHaveBeenCalled();

    const admitted = await observeHostedBookVisit(api, input, viewer, m.book_reader_title({}, options));
    await renderVisit(admitted);
    await waitForChapter('The keeper opened the eastern shutters.');
    expect(sourceRead.mock.calls[0]?.[0].data.request.address).toEqual(address);
    expect(backLink()?.getAttribute('href')).toBe(workReturn);
  } finally {
    mock.module('../src/books/reader/native-read', () => actualRead);
    window.history.replaceState(null, '', 'https://reader.test/en/');
    setLocale('en', { reload: false });
  }
});

test('Contents recovery preserves the selected body on retry and retains the Library exit on denial', async () => {
  const { HostedBookVisitView, parseHostedBookSearch } = await import('../src/books/reader/route');
  const selection = {
    release: ids.release,
    occurrence: ids.first,
    bodyLanguage: 'fr',
    bodyPost: ids.post,
    bodyRevision: ids.revision,
    bodySha256: 'a'.repeat(64),
    language: 'automatic',
    preferred: 'fr,en',
    subject: ids.author,
    catalogueReturn: '1',
    catalogueCursor: illustrativeBookLastCursor,
  };
  const search = parseHostedBookSearch({
    ...selection,
    view: 'contents',
    parent: ids.part,
    cursor: illustrativeBookCursor,
  });
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const navigate = mock((_href: string) => {});
  await act(async () =>
    root!.render(
      <HostedBookVisitView
        visit={{ state: 'unavailable' }}
        location={{ catalogueId: ids.catalogue, search }}
        locale="en"
        navigate={navigate}
        reload={() => {}}
      />,
    ),
  );
  const recovery = (label: string) => [...host.querySelectorAll('a')].find((link) => link.textContent === label)!;
  const first = recovery(m.book_reader_first_page());
  expect(Object.fromEntries(new URL(first.href).searchParams)).toEqual({
    ...selection,
    view: 'contents',
    parent: ids.part,
  });
  const chapter = recovery(m.book_reader_return_chapter());
  expect(Object.fromEntries(new URL(chapter.href).searchParams)).toEqual({
    ...selection,
    view: 'chapter',
    returnParent: ids.part,
    returnCursor: illustrativeBookCursor,
  });
  await click(chapter);
  expect(navigate).toHaveBeenCalledWith(chapter.getAttribute('href')!);

  const go = mock(() => {});
  const denied = parseHostedBookSearch({
    ...selection,
    view: 'chapter',
    catalogueReturn: undefined,
    catalogueCursor: undefined,
  });
  await act(async () =>
    root!.render(
      <HostedBookVisitView
        visit={{ state: 'denied', returnViewer: ids.post }}
        savedExit={{ preview: false, go, saved: () => {} }}
        location={{ catalogueId: ids.catalogue, search: denied }}
        locale="en"
        navigate={navigate}
        reload={() => {}}
      />,
    ),
  );
  const latest = new URL(recovery(m.knowledge_current_open()).href);
  expect(Object.fromEntries(latest.searchParams)).toEqual({
    subject: ids.author,
    view: 'contents',
    language: 'automatic',
    preferred: 'fr,en',
  });
  await click(recovery(m.library_hosted_return()));
  expect(go).toHaveBeenCalledTimes(1);
});

test('a signed-in reader can use passage bookmarks from a chapter link without a Subject', async () => {
  const { HostedBookVisitView, hostedBookSearch } = await import('../src/books/reader/route');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const actualRead = { ...(await import('../src/books/reader/native-read')) };
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const search = hostedBookSearch(await book.chapter());
  const location = { catalogueId: ids.catalogue, search };
  const viewer = { kind: 'session', subject: ids.author } as const;
  const visit = await observeHostedBookVisit(api, { ...location, locale: 'en' }, viewer, m.book_reader_title());
  if (visit.state !== 'ready') throw new Error('Expected an admitted exact chapter');
  mock.module('../src/books/reader/native-read', () => ({
    ...actualRead,
    readNativeHostedBook: async ({ data }: Parameters<typeof actualRead.readNativeHostedBook>[0]) =>
      readHostedBook(api, data.request, data.publicationTitle, new AbortController().signal),
  }));
  try {
    client = new QueryClient();
    client.setQueryData(['session'], { state: 'signed-in', subject: viewer.subject, csrfToken: 'reader-token' });
    host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    await act(async () =>
      root!.render(
        <QueryClientProvider client={client}>
          <PageVisitBinding>
            <HostedBookVisitView visit={visit} location={location} locale="en" navigate={() => {}} reload={() => {}} />
          </PageVisitBinding>
        </QueryClientProvider>,
      ),
    );
    await waitForChapter('The keeper opened the eastern shutters.');
    const panel = host.querySelector<HTMLDetailsElement>('[data-slot="checkpoint-panel"]')!;
    expect(panel.open).toBe(false);
    const trigger = panel.querySelector('summary')!;
    expect(trigger.getAttribute('aria-label')).toBe(m.book_reader_bookmarks_title());
    await click(trigger);
    const add = await waitForReader(
      () => panel.querySelector<HTMLButtonElement>('[data-slot="bookmark-add"]'),
      'bookmark editor',
    );
    await click(add);
    const sources = await waitForReader(
      () => panel.querySelector<HTMLSelectElement>('[data-slot="bookmark-source"]'),
      'bookmark sources',
    );
    expect(Array.from(sources.options, (option) => option.value)).toEqual(['account', 'device']);
    expect(panel.querySelector('[data-slot="bookmark-list"]')).not.toBeNull();
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_save());
  } finally {
    mock.module('../src/books/reader/native-read', () => actualRead);
  }
});

test('replacing route admission clears the old outline without an update during render', async () => {
  const { HostedBookVisitView, createHostedBookNavigation } = await import('../src/books/reader/route');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const actualRead = { ...(await import('../src/books/reader/native-read')) };
  const book = createIllustrativeHostedBook('nested', true);
  const { api } = await book.ready;
  const visit = await observeHostedBookVisit(
    api,
    { catalogueId: ids.catalogue, locale: 'en', search: {} },
    { kind: 'anonymous' },
    m.book_reader_title(),
  );
  if (visit.state !== 'ready') throw new Error('Expected an admitted book');
  const read = mock(
    async ({ data }: Parameters<typeof actualRead.readNativeHostedBook>[0]): Promise<BookReadResult> => {
      const result = await readHostedBook(api, data.request, data.publicationTitle, new AbortController().signal);
      if (result.state !== 'ready') return result;
      return {
        ...result,
        page: { ...result.page, currentReleaseRevisionId: data.currentReleaseRevisionId },
      };
    },
  );
  mock.module('../src/books/reader/native-read', () => ({ ...actualRead, readNativeHostedBook: read }));
  setLocale('en', { reload: false });
  window.history.replaceState(null, '', 'https://reader.test/en/');
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const navigation = createHostedBookNavigation();
  const render = (value: typeof visit) =>
    act(async () =>
      root!.render(
        <StrictMode>
          <HostedBookVisitView
            visit={value}
            navigation={navigation}
            locale="en"
            navigate={() => {}}
            reload={() => {}}
          />
        </StrictMode>,
      ),
    );
  const renderErrors = spyOn(console, 'error');
  try {
    await render(visit);
    await settle();
    await click(button(`${m.book_reader_contents()} · Part I · The journey`));
    expect(navigation.contents.outline.branch(ids.part)?.expanded).toBe(true);
    const generation = navigation.contents.generation();
    const before = read.mock.calls.length;
    await render({ ...visit, admission: { ...visit.admission, currentReleaseRevisionId: 'new-release' } });
    await settle();
    expect(read).toHaveBeenCalledTimes(before + 1);
    expect(navigation.contents.generation()).toBe(generation + 1);
    expect(navigation.contents.outline.branch(ids.part)).toBeUndefined();
    expect(host.textContent).toContain('Part I · The journey');
    expect(
      renderErrors.mock.calls.filter(([message]) => String(message).includes('Cannot update a component')),
    ).toEqual([]);
  } finally {
    renderErrors.mockRestore();
    mock.module('../src/books/reader/native-read', () => actualRead);
  }
});

test('the route entry retains one Router visit and releases contents and focus on session, page and path departure', async () => {
  const { createRootRoute, createRoute, createRouter, createMemoryHistory } = await import('@tanstack/react-router');
  const { hostedBookNavigationForRouter } = await import('../src/books/reader/route');
  const parent = createRootRoute();
  const reader = createRoute({ getParentRoute: () => parent, path: '/books/$id/read' });
  const elsewhere = createRoute({ getParentRoute: () => parent, path: '/elsewhere' });
  const path = `/books/${ids.catalogue}/read`;
  const router = createRouter({
    routeTree: parent.addChildren([reader, elsewhere]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  client = new QueryClient();
  const anonymous = { state: 'signed-out', subject: null, csrfToken: null };
  client.setQueryData(['session'], anonymous);
  await router.load();
  const navigation = hostedBookNavigationForRouter(router, client);
  const book = createIllustrativeHostedBook();
  await book.ready;
  const page = book.contents(ids.nested, illustrativeBookCursor);
  navigation.contents.observe(page);
  navigation.catalogues.bind('subject/en/anonymous');
  navigation.catalogues.observe(null);
  navigation.catalogues.stage(illustrativeBookCursor, 'next');
  navigation.catalogues.observe(illustrativeBookCursor);
  navigation.captureFocus({ kind: 'heading' });

  router.history.push(`${path}?cursor=next`);
  await router.load();
  expect(hostedBookNavigationForRouter(router, client)).toBe(navigation);
  expect(navigation.contents.getSnapshot().current?.cursor).toBe(illustrativeBookCursor);
  expect(navigation.focusOnRead()).toBeDefined();

  router.history.push(`/books/${ids.post}/read?view=catalogues`);
  await router.load();
  expect(hostedBookNavigationForRouter(router, client)).toBe(navigation);
  expect(navigation.contents.getSnapshot().current).toBeNull();
  expect(navigation.catalogues.trailForVisit('subject/en/anonymous', illustrativeBookCursor, true)).toEqual({
    page: 2,
    prior: [undefined],
  });

  // Even an equal successful credential observation retires the old visit synchronously.
  client.setQueryData(['session'], anonymous);
  expect(navigation.contents.getSnapshot().current).toBeNull();
  expect(navigation.focusOnRead()).toBeUndefined();
  expect(navigation.catalogues.getSnapshot().current).toBeNull();
  navigation.contents.observe(page);
  navigation.captureFocus({ kind: 'heading' });
  window.dispatchEvent(new window.Event('pagehide'));
  expect(navigation.contents.getSnapshot().current).toBeNull();
  expect(navigation.focusOnRead()).toBeUndefined();
  expect(hostedBookNavigationForRouter(router, client)).toBe(navigation);

  navigation.contents.observe(page);
  navigation.captureFocus({ kind: 'heading' });
  router.history.push('/elsewhere');
  await router.load();
  expect(navigation.contents.getSnapshot().current).toBeNull();
  expect(navigation.focusOnRead()).toBeUndefined();

  router.history.push(path);
  await router.load();
  const reopened = hostedBookNavigationForRouter(router, client);
  expect(reopened).not.toBe(navigation);
  expect(reopened.contents.getSnapshot().current).toBeNull();
  // The departed owner has released both subscriptions; subsequent events affect only the new owner.
  navigation.contents.observe(page);
  reopened.contents.observe(page);
  client.setQueryData(['session'], anonymous);
  expect(navigation.contents.getSnapshot().current?.cursor).toBe(illustrativeBookCursor);
  expect(reopened.contents.getSnapshot().current).toBeNull();
  window.dispatchEvent(new window.Event('pagehide'));
  expect(navigation.contents.getSnapshot().current?.cursor).toBe(illustrativeBookCursor);
  router.history.push('/elsewhere');
  await router.load();
});

test('a new native host incarnation can reopen the same address after pagehide without reviving the retired visit', async () => {
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const oldSource = observed(book.source);
  const render = await mount(oldSource, chapter);
  const retired = await waitForChapter('The keeper opened the eastern shutters.');
  await act(async () => window.dispatchEvent(new window.Event('pagehide')));
  expect(host.querySelector('article')).toBeNull();
  const freshSource = observed(book.source);
  await render({ source: freshSource, readingIdentity: freshSource });
  const reopened = await waitForChapter('The keeper opened the eastern shutters.');
  expect(reopened).not.toBe(retired);
  expect(freshSource.read).toHaveBeenCalledTimes(1);
  expect(oldSource.read).toHaveBeenCalledTimes(1);
});

test('Subject discovery keeps sparse continuation and a current publication link in the existing reader route', async () => {
  const { readHostedDiscovery } = await import('../src/books/reader/discovery');
  const { solePublication } = await import('../src/books/reader/catalogue-navigation');
  const { HostedBookVisitView, hostedBookSubjectHref } = await import('../src/books/reader/route');
  const requests: Request[] = [];
  const controller = new AbortController();
  const page: HostedDiscoveryPage = { subjectId: ids.post, items: [], nextCursor: illustrativeBookCursor };
  let response: unknown = page;
  let status = 200;
  const native = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(response, { status });
    },
  });
  async function read(cursor: string | undefined) {
    const before = requests.length;
    const result = await readHostedDiscovery(native, null, ids.post, cursor, controller.signal);
    expect(requests).toHaveLength(before + 1);
    const request = requests.at(-1)!;
    const url = new URL(request.url);
    expect(request.method).toBe('GET');
    expect(url.pathname).toBe(`/v1/subjects/${ids.post}/hostedCatalogues`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      includeTitle: '1',
      limit: '20',
      ...(cursor === undefined ? {} : { cursor }),
    });
    expect(request.cache).toBe('no-store');
    return result;
  }
  const result = await read(undefined);
  expect(result).toEqual({ state: 'ready', value: page });
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  async function render(value: HostedDiscoveryPage, locale: 'en' | 'zh-Hant' = 'en', cursor?: string) {
    await act(async () =>
      root!.render(
        <HostedBookVisitView
          visit={{ state: 'catalogues', page: value }}
          location={{ catalogueId: ids.post, search: { view: 'catalogues', ...(cursor ? { cursor } : {}) } }}
          locale={locale}
          navigate={() => {}}
          reload={() => {}}
        />,
      ),
    );
  }
  if (result.state !== 'ready') throw new Error('Expected sparse discovery');
  await render(result.value);
  const links = [...host.querySelectorAll('a')];
  expect(links.find((link) => link.textContent === m.publication_back())?.getAttribute('href')).toBe(
    `/en/subjects/${ids.post}`,
  );
  expect(links.find((link) => link.rel === 'next')?.getAttribute('href')).toBe(
    hostedBookSubjectHref(ids.post, 'en', illustrativeBookCursor),
  );
  expect(host.querySelector('ol')).toBeNull();
  const row = {
    catalogueId: ids.catalogue,
    revisionId: ids.release,
    sourceRevisionId: ids.structure,
    kind: 'publication' as const,
    threadId: ids.thread,
  };
  const one = { ...page, items: [row], nextCursor: null };
  expect(solePublication(one)).toEqual(row);
  expect(solePublication({ ...one, nextCursor: illustrativeBookCursor })).toBeNull();
  expect(solePublication(one, illustrativeBookCursor)).toBeNull();
  expect(solePublication({ ...one, items: [{ ...row, sourceRevisionId: null }] })).toBeNull();
  const title = '<img src=x onerror=alert(1)> & The public opening';
  const populated: HostedDiscoveryPage = {
    ...page,
    items: [
      { ...row, title },
      { ...row, catalogueId: ids.nested },
      { ...row, catalogueId: ids.part, title: '' },
    ],
  };
  expect(solePublication({ ...populated, nextCursor: null })).toBeNull();
  response = populated;
  const continued = await read(illustrativeBookCursor);
  expect(continued).toEqual({ state: 'ready', value: populated });
  if (continued.state !== 'ready') throw new Error('Expected continued discovery');
  for (const locale of ['en', 'zh-Hant'] as const) {
    await render(continued.value, locale, illustrativeBookCursor);
    const links = [...host.querySelectorAll<HTMLAnchorElement>('li a')];
    expect(links.map((link) => link.textContent)).toEqual([
      title,
      m.book_reader_publication({ number: 2 }, { locale }),
      m.book_reader_publication({ number: 3 }, { locale }),
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      populated.items.map(
        (item) =>
          `/${locale}/books/${item.catalogueId}/read?subject=${ids.post}&release=${ids.release}&catalogueReturn=1&catalogueCursor=${encodeURIComponent(illustrativeBookCursor)}`,
      ),
    );
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('nav a:last-child')?.getAttribute('href')).toBe(
      hostedBookSubjectHref(ids.post, locale, illustrativeBookCursor),
    );
  }
  await render({
    ...one,
    items: [
      { ...row, title },
      { ...row, catalogueId: ids.nested, title, threadId: null },
      { ...row, catalogueId: ids.part, sourceRevisionId: null },
    ],
  });
  const alternatives = [...host.querySelectorAll('li a')];
  expect(alternatives).toHaveLength(2);
  expect(alternatives[0]?.textContent).toContain(m.book_reader_publication_discussion());
  expect(alternatives[1]?.textContent).toContain(m.book_reader_publication_manuscript());
  expect(host.querySelector('li:last-child')?.textContent).toContain(m.book_reader_step_unavailable());

  await render(continued.value, 'en', illustrativeBookCursor);
  const chapterLink = new URL(host.querySelector<HTMLAnchorElement>('[data-book-catalogue]')!.href);
  expect(chapterLink.pathname).toBe(`/en/books/${ids.catalogue}/read`);
  expect(chapterLink.searchParams.get('subject')).toBe(ids.post);
  expect(chapterLink.searchParams.get('release')).toBe(ids.release);

  status = 503;
  expect(await read(illustrativeBookCursor)).toEqual({ state: 'unavailable' });
  status = 200;
  response = { ...page, items: [{ ...row, title: 'A new current opening' }], nextCursor: null };
  const retried = await read(illustrativeBookCursor);
  expect(retried).toEqual({ state: 'ready', value: response });
  if (retried.state !== 'ready') throw new Error('Expected retried discovery');
  await render(retried.value, 'en', illustrativeBookCursor);
  expect(host.querySelector('li a')?.textContent).toBe('A new current opening');
  expect(host.querySelectorAll('li a')).toHaveLength(1);
  expect(host.querySelectorAll('nav a')).toHaveLength(1); // The direct continuation can restart without inventing Previous.

  response = { ...page, items: [{ ...row, title: 'x'.repeat(512) }] };
  expect(await read(illustrativeBookCursor)).toEqual({ state: 'ready', value: response });
  for (const invalidTitle of ['x'.repeat(513), null, 42]) {
    response = { ...page, items: [{ ...row, title: invalidTitle }] };
    expect(await read(illustrativeBookCursor)).toEqual({ state: 'unavailable' });
  }
  for (const [code, state] of [
    [400, 'changed'],
    [412, 'changed'],
    [401, 'denied'],
    [403, 'denied'],
    [404, 'not-found'],
  ] as const) {
    status = code;
    expect(await read(illustrativeBookCursor)).toEqual({ state });
  }
  controller.abort();
  expect(requests.every((request) => request.signal.aborted)).toBe(true);
});

async function translatedPost() {
  const { documentParagraphs, fromPlainText, parseDocument } = await import('@rezics/document');
  const { exact, exactDocument } = await createIllustrativeBookBody(
    fromPlainText('渡轮靠岸了。\n河流汇入大海。'),
    ids.harborPost,
    ids.harborRevision,
  );
  const document = parseDocument(JSON.parse(Buffer.from(exactDocument.canonicalBytes, 'base64').toString('utf8')));
  const documentPosition = { blockId: documentParagraphs(document)[1]!.id, offset: 3 };
  return { exact, exactDocument, document, documentPosition };
}

test('native checkpoints use body-free metadata for observation and CAS readback', async () => {
  const { readHostedCheckpoint, writeHostedCheckpoint } = await import('../src/books/reader/checkpoint-api');
  const subjectId = ids.subject;
  const { exact, documentPosition } = await translatedPost();
  const address = {
    catalogueId: ids.catalogue,
    publicationRevisionId: ids.release,
    occurrenceId: ids.first,
    bodyLanguage: 'zh-Hans',
    targetPostId: exact.postId,
    targetRevisionId: exact.revisionId,
    targetSha256: exact.sha256,
    documentPosition,
  };
  const saved = {
    state: 'saved' as const,
    subjectId,
    revision: '2',
    address,
    metadata: {
      availability: 'available' as const,
      occurrenceId: ids.first,
      parentId: ids.nested,
      position: 0,
      kind: 'chapter' as const,
      title: '渡轮',
      bodyLanguage: 'zh-Hans',
      target: { threadId: ids.thread, ...exact },
    },
  };
  let response: unknown = { state: 'none', subjectId, revision: '0' };
  const requests: Request[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      expect(request.headers.get('authorization')).toBe('Bearer member');
      const url = new URL(request.url);
      if (request.method === 'GET') {
        expect(url.pathname).toBe('/v1/libraryHostedReading/metadata');
        expect([...url.searchParams.entries()]).toEqual([['subjectId', subjectId]]);
        expect(request.cache).toBe('no-store');
        expect(request.redirect).toBe('manual');
        return Response.json(response);
      }
      if (request.method === 'PUT') return Response.json({ subjectId, revision: '2', address });
      if (request.method === 'POST') {
        response = { state: 'none', subjectId, revision: '3' };
        return Response.json({ subjectId, cleared: true });
      }
      throw new Error(`Unexpected checkpoint request: ${request.method} ${url.pathname}`);
    },
  });
  const signal = new AbortController().signal;
  const metadataReads = () =>
    requests.filter(
      (request) => request.method === 'GET' && new URL(request.url).pathname === '/v1/libraryHostedReading/metadata',
    );
  const expectMetadataReads = (count: number) => {
    expect(metadataReads()).toHaveLength(count);
    expect(
      requests.some(
        (request) => request.method === 'GET' && new URL(request.url).pathname === '/v1/libraryHostedReading',
      ),
    ).toBe(false);
  };
  expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual({
    state: 'ready',
    value: { state: 'none', subjectId, revision: '0' },
  });
  expectMetadataReads(1);
  response = saved;
  const expected = (position: number) => ({
    state: 'ready',
    value: {
      state: 'saved',
      subjectId,
      revision: '2',
      address,
      resume: { availability: 'available', title: '渡轮', position, targetPostId: exact.postId },
    },
  });
  expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual(expected(0));
  expectMetadataReads(2);
  response = {
    ...saved,
    metadata: { availability: 'unavailable', occurrenceId: ids.first, kind: 'chapter' },
  };
  expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual({
    state: 'ready',
    value: { state: 'saved', subjectId, revision: '2', address, resume: { availability: 'unavailable' } },
  });
  expectMetadataReads(3);
  response = { ...saved, metadata: { ...saved.metadata, bodyLanguage: 'en' } };
  expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual({ state: 'unavailable' });
  expectMetadataReads(4);
  response = saved;
  const command = { kind: 'save' as const, subjectId, expectedRevision: '1', address };
  const written = await writeHostedCheckpoint(native, 'Bearer member', command, 'save-same-key', signal);
  expect(written).toEqual(expected(0));
  const put = requests.find((request) => request.method === 'PUT')!;
  expect(new URL(put.url).pathname).toBe('/v1/libraryHostedReading');
  expect(put.headers.get('idempotency-key')).toBe('"save-same-key"');
  expect(await put.json()).toEqual({ ...address, subjectId, expectedRevision: '1' });
  expectMetadataReads(5);
  const cleared = await writeHostedCheckpoint(
    native,
    'Bearer member',
    { kind: 'clear', subjectId, expectedRevision: '2' },
    'clear-key',
    signal,
  );
  expect(cleared).toEqual({ state: 'ready', value: { state: 'none', subjectId, revision: '3' } });
  const clear = requests.find((request) => request.method === 'POST')!;
  expect(new URL(clear.url).pathname).toBe('/v1/libraryHostedReading:clear');
  expect(clear.headers.get('idempotency-key')).toBe('"clear-key"');
  expect(await clear.json()).toEqual({ subjectId, expectedRevision: '2' });
  expectMetadataReads(6);
  expect(await writeHostedCheckpoint(native, 'Bearer member', command, 'save-same-key', signal)).toEqual({
    state: 'applied',
  });
  response = {
    ...saved,
    metadata: { ...saved.metadata, target: { ...saved.metadata.target, revisionId: ids.currentRelease } },
  };
  expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual({ state: 'unavailable' });
  expectMetadataReads(8);
  // A second reader device can write the identical address before the original receipt is replayed.
  response = { ...saved, revision: '4' };
  expect(await writeHostedCheckpoint(native, 'Bearer member', command, 'save-same-key', signal)).toEqual({
    state: 'applied',
  });
  // Receiver compatibility only: the Library server schema is separately owned.
  for (const position of [511, 512, Number.MAX_SAFE_INTEGER]) {
    response = { ...saved, metadata: { ...saved.metadata, position } };
    expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual(expected(position));
  }
  for (const position of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, '512', null, {}]) {
    response = { ...saved, metadata: { ...saved.metadata, position } };
    expect(await readHostedCheckpoint(native, 'Bearer member', subjectId, signal)).toEqual({ state: 'unavailable' });
  }
});

test('checkpoint recovery reads the effect before the HTTP status, including wrapped closure and lost readback', async () => {
  const { writeHostedCheckpoint } = await import('../src/books/reader/checkpoint-api');
  const problem = (status: number, code: string, title: string, effect_status: string) =>
    Response.json(
      {
        type: 'https://rezics.com/problems/' + code,
        status,
        code,
        title,
        effect_status,
        request_id: crypto.randomUUID(),
        retryable: status === 429,
      },
      { status, headers: { 'content-type': 'application/problem+json', 'retry-after': '15' } },
    );
  const responses = [
    problem(403, 'platform_closed', 'Platform Closed', 'not_applied'),
    problem(403, 'forbidden', 'Forbidden', 'not_applied'),
    problem(429, 'rate_limited', 'Request Budget Exhausted', 'not_applied'),
    problem(409, 'conflict', 'Conflict', 'applied'),
    Response.json({ code: 'conflict' }, { status: 409 }),
    Response.json({ subjectId: ids.post, cleared: true }),
  ];
  const native = withPlatformClosedRecognition(
    createKernelClient('https://kernel.test', {
      fetch: async () => {
        const response = responses.shift();
        if (!response) throw new TypeError('metadata response lost');
        return response;
      },
    }),
  );
  const clear = () =>
    writeHostedCheckpoint(
      native,
      'Bearer member',
      { kind: 'clear', subjectId: ids.post, expectedRevision: '2' },
      'clear-key',
      new AbortController().signal,
    );
  expect(await clear()).toMatchObject({ state: 'denied', access: 'closed' });
  expect(await clear()).toMatchObject({ state: 'denied', access: 'denied' });
  expect(await clear()).toEqual({ state: 'retry', retryAfterSeconds: 15 });
  expect(await clear()).toMatchObject({ state: 'applied' });
  expect(await clear()).toEqual({ state: 'uncertain' });
  expect(await clear()).toEqual({ state: 'applied' });
});

test('checkpoint save and restore use the authored anchor in a code-only chapter', async () => {
  const actual = { ...(await import('../src/books/reader/native-checkpoint')) };
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const codeDocument = {
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { id: 'code-anchor', lang: 'ar', dir: 'rtl', language: 'typescript' },
          content: [{ type: 'text', text: 'const answer = 42;\n' }],
        },
      ],
    },
  } satisfies BookDocument['document'];
  const source: HostedBookSource = {
    getSnapshot: () => book.source.getSnapshot(),
    subscribe: (retired) => book.source.subscribe(retired),
    read: async (request, signal) => {
      const result = await book.source.read(request, signal);
      if (result.state !== 'ready' || result.page.kind !== 'chapter') return result;
      return { ...result, page: { ...result.page, body: { ...result.page.body, document: codeDocument } } };
    },
  };
  const savedAddress = {
    catalogueId: chapter.publication.id,
    publicationRevisionId: chapter.publication.releaseRevisionId!,
    occurrenceId: chapter.selection.occurrenceId,
    targetPostId: chapter.selection.body.postId,
    targetRevisionId: chapter.selection.body.revisionId,
    targetSha256: chapter.selection.body.sha256,
    documentPosition: { blockId: 'code-anchor', offset: 73 },
  };
  const read = deferred<Awaited<ReturnType<typeof actual.readNativeHostedCheckpoint>>>();
  const reads = mock(() => read.promise);
  let writeCount = 0;
  const writes = mock(async (input: Parameters<typeof actual.writeNativeHostedCheckpoint>[0]) => {
    if (++writeCount === 1) throw new TypeError('network unavailable');
    if (input.data.command.kind !== 'save') return { state: 'conflict' as const };
    return {
      state: 'ready' as const,
      value: {
        state: 'saved' as const,
        subjectId: ids.post,
        revision: '1',
        address: input.data.command.address,
        resume: { availability: 'unavailable' as const },
      },
    };
  });
  mock.module('../src/books/reader/native-checkpoint', () => ({
    ...actual,
    readNativeHostedCheckpoint: reads,
    writeNativeHostedCheckpoint: writes,
  }));
  const original = window.scrollBy;
  const scroll = mock(() => {});
  window.scrollBy = scroll;
  try {
    const { HostedBookCheckpoint } = await import('../src/books/reader/checkpoint');
    const render = await mount(source, chapter, {
      renderCheckpoint: (page, isCurrent, position) => (
        <HostedBookCheckpoint
          page={page}
          position={position}
          isCurrent={isCurrent}
          subjectId={ids.post}
          viewer={ids.author}
          locale="en"
          reload={() => {}}
        />
      ),
    });
    const visible = await waitForReader(
      () => host.querySelector<HTMLElement>('article [data-block-id="code-anchor"]'),
      'authored code block',
    );
    expect(visible.tagName).toBe('DIV');
    expect(visible.getAttribute('lang')).toBe('ar');
    expect(visible.getAttribute('dir')).toBe('rtl');
    expect(visible.querySelector('code')?.textContent).toBe('const answer = 42;\n');
    visible.getBoundingClientRect = () => new window.DOMRect(0, 600, 300, 80) as DOMRect;
    await act(async () =>
      read.resolve({
        state: 'ready',
        csrfToken: 'csrf',
        value: {
          state: 'saved',
          subjectId: ids.post,
          revision: '1',
          resume: { availability: 'available', title: 'Saved', targetPostId: chapter.selection.body.postId },
          address: savedAddress,
        },
      }),
    );
    await settle();
    expect(scroll.mock.calls).toHaveLength(1);
    visible.getBoundingClientRect = () => new window.DOMRect(0, 120, 300, 80) as DOMRect;
    await click(host.querySelector<HTMLElement>('[data-slot="checkpoint-panel"] > summary')!);
    await click(button(m.book_reader_checkpoint_save()));
    const command = writes.mock.calls[0]![0].data.command;
    expect(command.kind === 'save' && command.address.documentPosition).toEqual({
      blockId: 'code-anchor',
      offset: 0,
    });
    visible.getBoundingClientRect = () => new window.DOMRect(0, -200, 300, 80) as DOMRect;
    expect(host.textContent).toContain(m.book_reader_checkpoint_uncertain());
    await click(button(m.book_reader_checkpoint_retry_save()));
    expect(writes.mock.calls[1]![0].data).toEqual(writes.mock.calls[0]![0].data);
    expect(writes.mock.calls[1]![0].headers).toEqual({ 'X-CSRF-Token': 'csrf' });
    expect(host.textContent).toContain(m.book_reader_checkpoint_saved());
    expect(host.textContent).toContain(m.book_reader_checkpoint_withheld());
    expect(host.querySelector('[data-slot="checkpoint-resume"]')).toBeNull();
    const { within } = await import('@testing-library/dom');
    await click(within(host).getByRole('button', { name: m.book_reader_checkpoint_details() }));
    const dialog = await within(document.body).findByRole('dialog', { name: m.book_reader_checkpoint_details() });
    await click(within(dialog).getByRole('button', { name: m.book_reader_checkpoint_clear() }));
    expect(host.textContent).toContain(m.book_reader_changed());
    expect(writes.mock.calls[2]![0].data.command).toEqual({
      kind: 'clear',
      subjectId: ids.post,
      expectedRevision: '1',
    });
    let complete!: (value: Awaited<ReturnType<typeof reads>>) => void;
    reads.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await render({ address: book.contents(ids.nested) });
    await act(async () => book.replace());
    await settle();
    await act(async () =>
      complete({ state: 'ready', csrfToken: 'csrf', value: { state: 'none', subjectId: ids.post, revision: '2' } }),
    );
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_title());
  } finally {
    window.scrollBy = original;
    mock.module('../src/books/reader/native-checkpoint', () => actual);
  }
});

test('block positions are article-scoped, exact, once-only and cancelled by scrolling or retirement', async () => {
  const { createCheckpointPosition, captureCheckpointBlock } = await import('../src/books/reader/checkpoint-position');
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const result = await book.source.read(
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    new AbortController().signal,
  );
  if (result.state !== 'ready' || result.page.kind !== 'chapter') throw new Error('Expected admitted chapter');
  const page = result.page;
  const article = document.createElement('article');
  const controls = document.createElement('section');
  const frame = document.createElement('div');
  frame.getBoundingClientRect = () => new window.DOMRect(0, 0, 390, 80) as DOMRect;
  frame.dataset.slot = 'reading-position';
  frame.dataset.pinned = 'true';
  frame.style.scrollMarginTop = '72px';
  frame.style.position = 'sticky';
  frame.append(controls);
  document.body.append(frame, article);
  const add = (id: string, top: number, parent = article) => {
    const block = document.createElement('p');
    block.setAttribute('data-block-id', id);
    block.getBoundingClientRect = () => new window.DOMRect(0, top, 300, 100) as DOMRect;
    parent.append(block);
    return block;
  };
  add('outside', 100, document.body);
  add('above', -200);
  const covered = add('covered', 96);
  covered.setAttribute('aria-hidden', 'true');
  add('visible', 100);
  const savedBlock = add('saved', 600);
  expect(captureCheckpointBlock(article, controls)).toEqual({ blockId: 'visible', offset: 0 });
  const footer = document.createElement('nav');
  footer.dataset.slot = 'chapter-footer';
  footer.style.position = 'sticky';
  footer.getBoundingClientRect = () => new window.DOMRect(0, 100, 390, 44) as DOMRect;
  article.after(footer);
  expect(captureCheckpointBlock(article, controls)).toBeNull();
  footer.remove();
  const address = {
    catalogueId: chapter.publication.id,
    publicationRevisionId: chapter.publication.releaseRevisionId!,
    occurrenceId: chapter.selection.occurrenceId,
    targetPostId: chapter.selection.body.postId,
    targetRevisionId: chapter.selection.body.revisionId,
    targetSha256: chapter.selection.body.sha256,
    documentPosition: { blockId: 'saved', offset: 37 },
  };
  const saved = {
    state: 'saved' as const,
    subjectId: ids.post,
    revision: '1',
    address,
    resume: { availability: 'available' as const, title: 'Saved', targetPostId: chapter.selection.body.postId },
  };
  const original = window.scrollBy;
  const scroll = mock(() => {});
  window.scrollBy = scroll;
  try {
    let live = true;
    const position = createCheckpointPosition(page, { current: article }, () => live);
    const disconnect = position.connect();
    await settle();
    const focused = document.activeElement;
    position.restore(saved, controls);
    await settle();
    expect(scroll.mock.calls).toEqual([[{ top: 432, behavior: 'instant' }]]);
    expect(document.activeElement).toBe(focused);
    expect(saved.address.documentPosition.offset).toBe(37);
    position.restore(saved, controls);
    await settle();
    expect(scroll.mock.calls).toHaveLength(1);
    disconnect();
    // Every exact coordinate matters, including two occurrences reusing identical bytes.
    for (const field of [
      'catalogueId',
      'publicationRevisionId',
      'occurrenceId',
      'targetRevisionId',
      'targetSha256',
    ] as const) {
      const other = createCheckpointPosition(page, { current: article }, () => true);
      const stop = other.connect();
      other.restore({ ...saved, address: { ...address, [field]: 'different' } }, controls);
      await settle();
      stop();
    }
    for (const reason of [
      'null',
      'missing',
      'withheld',
      'viewer',
      'scroll',
      'pending-scroll',
      'turn',
      'pending-turn',
      'retired',
    ] as const) {
      live = true;
      const other = createCheckpointPosition(page, { current: article }, () => live);
      const stop = other.connect();
      await settle();
      if (reason === 'turn') other.cancelRestore();
      if (reason === 'viewer') live = false;
      if (reason === 'scroll') window.dispatchEvent(new window.WheelEvent('wheel'));
      if (reason === 'retired') stop();
      other.restore(
        {
          ...saved,
          address: {
            ...address,
            documentPosition:
              reason === 'null' ? null : { blockId: reason === 'missing' ? 'outside' : 'saved', offset: 37 },
          },
          resume: reason === 'withheld' ? { availability: 'unavailable' } : saved.resume,
        },
        controls,
      );
      if (reason === 'pending-turn') other.cancelRestore();
      if (reason === 'pending-scroll') window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'PageDown' }));
      await settle();
      stop();
    }
    expect(scroll.mock.calls).toHaveLength(1);
    frame.dataset.pinned = 'false';
    const flowing = createCheckpointPosition(page, { current: article }, () => true);
    const stopFlowing = flowing.connect();
    await settle();
    flowing.restore(saved, controls);
    await settle();
    expect(scroll.mock.calls[1]).toEqual([{ top: 512, behavior: 'instant' }]);
    stopFlowing();
    savedBlock.remove();
  } finally {
    frame.remove();
    window.scrollBy = original;
  }
});

test('a fresh exact reading restores the private block after admission and leaves its public link unchanged', async () => {
  const actual = { ...(await import('../src/books/reader/native-checkpoint')) };
  const book = createIllustrativeHostedBook();
  const chapter = await book.chapter();
  const read = deferred<Awaited<ReturnType<typeof actual.readNativeHostedCheckpoint>>>();
  mock.module('../src/books/reader/native-checkpoint', () => ({
    ...actual,
    readNativeHostedCheckpoint: () => read.promise,
  }));
  const original = window.scrollBy;
  const scroll = mock(() => {});
  window.scrollBy = scroll;
  try {
    const { HostedBookCheckpoint } = await import('../src/books/reader/checkpoint');
    await mount(book.source, chapter, {
      renderCheckpoint: (page, isCurrent, position) => (
        <HostedBookCheckpoint
          page={page}
          isCurrent={isCurrent}
          position={position}
          subjectId={ids.post}
          viewer={ids.author}
          locale="en"
          reload={() => {}}
        />
      ),
    });
    const block = await waitForReader(
      () => host.querySelector<HTMLElement>('article [data-block-id]'),
      'restorable chapter block',
    );
    block.getBoundingClientRect = () => new window.DOMRect(0, 600, 300, 100) as DOMRect;
    await act(async () =>
      read.resolve({
        state: 'ready',
        csrfToken: 'csrf',
        value: {
          state: 'saved',
          subjectId: ids.post,
          revision: '1',
          resume: { availability: 'available', title: 'Saved', targetPostId: chapter.selection.body.postId },
          address: {
            catalogueId: chapter.publication.id,
            publicationRevisionId: chapter.publication.releaseRevisionId!,
            occurrenceId: chapter.selection.occurrenceId,
            targetPostId: chapter.selection.body.postId,
            targetRevisionId: chapter.selection.body.revisionId,
            targetSha256: chapter.selection.body.sha256,
            documentPosition: { blockId: block.dataset.blockId!, offset: 73 },
          },
        },
      }),
    );
    await settle();
    expect(scroll.mock.calls).toHaveLength(1);
    const link = host.querySelector<HTMLAnchorElement>('[data-slot="checkpoint-resume"]')!;
    const url = new URL(link.href);
    expect([...url.searchParams.keys()].sort()).toEqual([
      'bodyPost',
      'bodyRevision',
      'bodySha256',
      'occurrence',
      'release',
      'subject',
      'view',
    ]);
    expect(url.searchParams.get('bodyPost')).toBe(chapter.selection.body.postId);
    expect(url.searchParams.get('bodyRevision')).toBe(chapter.selection.body.revisionId);
    expect(url.searchParams.get('bodySha256')).toBe(chapter.selection.body.sha256);
    expect(url.hash).toBe('');
    await settle();
    expect(scroll.mock.calls).toHaveLength(1);
  } finally {
    window.scrollBy = original;
    mock.module('../src/books/reader/native-checkpoint', () => actual);
  }
});

test('branch More appends sparse pages and focuses only within its requester', async () => {
  const book = createIllustrativeHostedBook('multiple-pages');
  await book.ready;
  const source = observed(book.source);
  await mount(source, book.contents(ids.nested));
  const external = document.createElement('button');
  document.body.append(external);
  external.focus();
  await act(async () => {
    button(m.book_reader_more()).dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  await settle();
  expect(document.activeElement).toBe(external);
  expect(host.textContent).toContain('Dawn / 黎明');
  expect(host.textContent).toContain('Dawn, an echo / 再読');
  await click(button(m.book_reader_more()));
  expect(source.read.mock.calls.at(-1)?.[0].address).toEqual(book.contents(ids.nested, illustrativeBookLastCursor));
  expect(host.querySelectorAll('[data-occurrence]')).toHaveLength(2);
  expect(host.textContent).not.toContain(m.book_reader_empty());
  expect(host.textContent).toContain(m.book_reader_level_end());
  expect(document.activeElement?.hasAttribute('data-branch-result')).toBe(true);
  expect(document.activeElement).not.toBe(host.querySelector('h1'));
  expect(source.read).toHaveBeenCalledTimes(3);
});

test('a long branch mounts one window, returns locally, and retains a chapter’s exact cursor', async () => {
  const book = createIllustrativeHostedBook('long-contents');
  await book.ready;
  const source = observed(book.source);
  const navigate = mock((_address: BookAddress, _origin: BookAddress | null) => {});
  await mount(source, book.contents(ids.nested), { onNavigate: navigate });
  const branch = () => host.querySelector(`[data-branch="${ids.nested}"]`)!;
  const rows = () => branch().querySelectorAll(':scope > ol > li[data-occurrence]');
  const read = (label: string) =>
    [...branch().querySelectorAll('button')].find((element) => element.textContent === label)!;

  expect(rows()).toHaveLength(20);
  expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(0));
  await click(read(m.book_reader_more()));
  expect(rows()).toHaveLength(20);
  expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(20));
  expect(document.activeElement?.textContent).toContain(illustrativeChapterTitle(20));

  await click(read('1'));
  expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(0));
  expect(document.activeElement?.textContent).toContain(illustrativeChapterTitle(0));
  await click(read('2'));
  expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(20));
  expect(source.read).toHaveBeenCalledTimes(2);

  for (let index = 40; index < illustrativeChapterCount; index += 20) {
    await click(read(m.book_reader_more()));
    expect(rows()).toHaveLength(Math.min(20, illustrativeChapterCount - index));
    expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(index));
  }
  expect(read(m.book_reader_more())).toBeUndefined();
  await click(read('1'));
  expect(rows()[0]?.textContent).toContain(illustrativeChapterTitle(0));
  await click(read('13'));
  expect(source.read).toHaveBeenCalledTimes(13);
  expect(rows()).toHaveLength(3);
  expect(rows()[2]?.textContent).toContain(illustrativeChapterTitle(illustrativeChapterCount - 1));
  await click(rows()[2]!.querySelector('button')!);
  const [chapter, origin] = navigate.mock.calls[0]!;
  expect(chapter.kind).toBe('chapter');
  expect(origin).toEqual({
    ...book.contents(ids.nested, 'illustrative:long-contents/+page=13'),
    selection: chapter.selection,
  });
});

test('a sparse contents address can return to its exact chapter without fabricating a selected row', async () => {
  const book = createIllustrativeHostedBook('multiple-pages');
  const chapter = await book.chapter(true);
  const origin = { ...book.contents(ids.nested, illustrativeBookLastCursor), selection: chapter.selection };
  const source = observed(book.source);
  await mount(source, origin);
  const returnButton = await waitForReaderButton(m.book_reader_return_chapter());
  expect(source.read).toHaveBeenCalledTimes(1);
  expect(source.read.mock.calls[0]?.[0].address).toEqual(origin);
  expect(host.textContent).toContain(m.book_reader_empty());
  expect(host.querySelector('[aria-current="location"]')).toBeNull();
  expect(host.querySelector('[data-occurrence]')).toBeNull();
  await click(returnButton);
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(source.read.mock.calls[1]?.[0].address).toEqual(chapter);
});

test('chooser coordinates bound exact predecessors, preserve pending traversal, and validate public return operands', async () => {
  const { createBookCatalogueNavigation, bookCatalogueReturn, withBookCatalogueReturn } =
    await import('../src/books/reader/catalogue-navigation');
  const { parseHostedBookSearch, hostedBookHref } = await import('../src/books/reader/address');
  const { locales } = await import('../src/paraglide/runtime.js');
  const coordinates = createBookCatalogueNavigation();
  coordinates.bind('subject/en/viewer-a');
  coordinates.observe(null);
  coordinates.stage(illustrativeBookCursor, 'next');
  coordinates.observe(null); // An old-page rerender during the pending read cannot lose the traversal.
  coordinates.observe(illustrativeBookCursor);
  expect(coordinates.trailForVisit('subject/en/viewer-a', illustrativeBookCursor, true)).toEqual({
    page: 2,
    prior: [undefined],
  });
  coordinates.observe(null); // Browser Back, then Forward, retains observed predecessor evidence.
  coordinates.observe(illustrativeBookCursor);
  expect(coordinates.trailForVisit('subject/en/viewer-a', illustrativeBookCursor, true)).toEqual({
    page: 2,
    prior: [undefined],
  });
  for (let index = 0; index < 12; index++) {
    coordinates.stage(`opaque/${index}+${'x'.repeat(4080)}`, 'next');
    coordinates.observe(`opaque/${index}+${'x'.repeat(4080)}`);
  }
  expect(coordinates.getSnapshot().pages).toHaveLength(9);
  const clipped = coordinates.getSnapshot().pages;
  expect(coordinates.trailForVisit('subject/en/viewer-a', clipped.at(-1)!.cursor, true)).toEqual({
    page: 14,
    prior: clipped.slice(0, -1).map(({ cursor }) => cursor),
  });
  expect(coordinates.trailForVisit('subject/en/viewer-a', clipped[0]!.cursor, true)).toEqual({ page: 6, prior: [] });
  coordinates.stage('unread', 'next');
  expect(coordinates.trailForVisit('subject/en/viewer-a', 'unread', false)).toEqual({
    page: null,
    prior: [clipped.at(-1)!.cursor],
  });
  coordinates.stage(clipped[0]!.cursor, 'exact');
  expect(coordinates.trailForVisit('subject/en/viewer-a', clipped[0]!.cursor, false)).toEqual({
    page: null,
    prior: [],
  });
  coordinates.stage(null, 'first');
  coordinates.observe(null);
  expect(coordinates.getSnapshot().pages).toEqual([{ cursor: null }]);
  for (const scope of ['subject/ja/viewer-a', 'subject/ja/viewer-b', 'other-subject/ja/viewer-b']) {
    coordinates.bind(scope);
    expect(coordinates.getSnapshot().pages).toEqual([]);
    coordinates.observe(illustrativeBookCursor);
    expect(coordinates.trailForVisit(scope, illustrativeBookCursor, true)).toEqual({ page: null, prior: [] });
  }
  for (const locale of locales) {
    for (const cursor of [null, illustrativeBookCursor, 'x'.repeat(4096)]) {
      const origin = { subjectId: ids.post, cursor };
      const href = withBookCatalogueReturn(
        hostedBookHref(ids.catalogue, locale, {
          release: ids.release,
          occurrence: ids.first,
          returnCursor: illustrativeBookLastCursor,
        }),
        origin,
      );
      const search = parseHostedBookSearch(Object.fromEntries(new URL(href, 'https://reader.test').searchParams));
      expect(bookCatalogueReturn(search)).toEqual(origin);
      expect(search.release).toBe(ids.release);
      expect(search.occurrence).toBe(ids.first);
      expect(search.returnCursor).toBe(illustrativeBookLastCursor);
    }
    for (const label of [
      m.book_reader_catalogues_heading,
      m.book_reader_catalogues_return,
      m.book_reader_catalogues_recovery,
    ])
      expect(label({}, { locale })).not.toContain('book_reader_');
  }
  expect(bookCatalogueReturn({ subject: ids.post })).toBeNull();
  expect(parseHostedBookSearch({ catalogueReturn: 1 }).catalogueReturn).toBe('1');
  expect(parseHostedBookSearch({ catalogueReturn: '1' }).catalogueReturn).toBe('1');
  expect(() => parseHostedBookSearch({ catalogueReturn: 'other' })).toThrow();
  expect(() => parseHostedBookSearch({ catalogueReturn: 2 })).toThrow();
  expect(() => parseHostedBookSearch({ catalogueCursor: 'x'.repeat(4097) })).toThrow();
  expect(() => parseHostedBookSearch({ view: 'catalogues', cursor: 'x'.repeat(4097) })).toThrow();
});

test('the mounted chooser keeps its previous page when a different Subject navigation is abandoned', async () => {
  const { HostedBookVisitView, createHostedBookNavigation, hostedBookSubjectHref } =
    await import('../src/books/reader/route');
  const navigation = createHostedBookNavigation();
  const navigate = mock(() => {});
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  const render = (subjectId: string, cursor?: string, sibling?: ReactNode) => (
    <StrictMode>
      <Suspense fallback={null}>
        <HostedBookVisitView
          visit={{
            state: 'catalogues',
            page: { subjectId, items: [], nextCursor: cursor ? null : illustrativeBookCursor },
          }}
          location={{ catalogueId: subjectId, search: { view: 'catalogues', ...(cursor ? { cursor } : {}) } }}
          locale="en"
          navigation={navigation}
          navigate={navigate}
          reload={() => {}}
        />
        {sibling}
      </Suspense>
    </StrictMode>
  );
  const link = (rel: 'prev' | 'next') =>
    [...host.querySelectorAll<HTMLAnchorElement>('nav a')].find((anchor) => anchor.rel === rel);
  await act(async () => root!.render(render(ids.post)));
  await click(link('next')!);
  expect(navigate).toHaveBeenCalledWith(hostedBookSubjectHref(ids.post, 'en', illustrativeBookCursor));
  await act(async () => root!.render(render(ids.post, illustrativeBookCursor)));
  const previousHref = hostedBookSubjectHref(ids.post, 'en');
  expect(link('prev')?.getAttribute('href')).toBe(previousHref);
  const pending = new Promise<never>(() => {});
  let suspended = false;
  function PendingDestination(): never {
    suspended = true;
    throw pending;
  }
  await act(async () => {
    startTransition(() => root!.render(render(ids.part, undefined, <PendingDestination />)));
  });
  expect(suspended).toBe(true);
  await act(async () => root!.render(render(ids.post, illustrativeBookCursor)));
  expect(link('prev')?.getAttribute('href')).toBe(previousHref);
  await act(async () => root!.render(render(ids.part)));
  expect(link('prev')).toBeUndefined();
});

test('the mounted chooser rereads exact sparse, previous, retry, first and selected-publication return addresses', async () => {
  const { createRootRoute, createRouter, createMemoryHistory, Outlet, RouterProvider } =
    await import('@tanstack/react-router');
  const { readHostedDiscovery } = await import('../src/books/reader/discovery');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const { hostedBookNavigationForRouter, hostedBookSubjectHref } = await import('../src/books/reader/route');
  const actualVisit = { ...(await import('../src/books/reader/native-visit')) };
  const actualRead = { ...(await import('../src/books/reader/native-read')) };
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const cursors: (string | null)[] = [];
  let failedCursor: string | null | undefined;
  let expired = false;
  let unavailableBook = false;
  let publicationReads = 0;
  const row = {
    catalogueId: ids.catalogue,
    revisionId: ids.release,
    kind: 'publication' as const,
    sourceRevisionId: ids.structure,
    threadId: ids.thread,
    title: 'The selected public opening',
  };
  const native = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      const url = new URL(String(input));
      const cursor = url.searchParams.get('cursor');
      cursors.push(cursor);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        includeTitle: '1',
        limit: '20',
        ...(cursor ? { cursor } : {}),
      });
      if (cursor === failedCursor) {
        failedCursor = undefined;
        return Response.json({}, { status: 503 });
      }
      if (expired && cursor) return Response.json({}, { status: 400 });
      return Response.json({
        subjectId: ids.post,
        items: cursor === illustrativeBookCursor ? [] : [{ ...row, ...(cursor ? {} : { catalogueId: ids.author }) }],
        nextCursor:
          cursor === null
            ? illustrativeBookCursor
            : cursor === illustrativeBookCursor
              ? illustrativeBookLastCursor
              : null,
      });
    },
  });
  mock.module('../src/books/reader/native-visit', () => ({
    readHostedBookVisit: async ({ data }: Parameters<typeof actualVisit.readHostedBookVisit>[0]) => {
      if (data.search.view === 'catalogues') {
        const result = await readHostedDiscovery(
          native,
          null,
          data.catalogueId,
          data.search.cursor,
          new AbortController().signal,
        );
        return result.state === 'ready' ? { state: 'catalogues', page: result.value } : result;
      }
      publicationReads++;
      return unavailableBook
        ? { state: 'denied' }
        : observeHostedBookVisit(api, data, { kind: 'anonymous' }, m.book_reader_title());
    },
  }));
  mock.module('../src/books/reader/native-read', () => ({
    ...actualRead,
    readNativeHostedBook: async ({ data }: Parameters<typeof actualRead.readNativeHostedBook>[0]) =>
      readHostedBook(api, data.request, data.publicationTitle, new AbortController().signal),
  }));
  try {
    const { Route } = await import('../src/routes/books_.$id.read');
    setLocale('en', { reload: false });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    const parent = createRootRoute({
      component: () => (
        <QueryClientProvider client={client}>
          <PageVisitBinding>
            <Outlet />
          </PageVisitBinding>
        </QueryClientProvider>
      ),
    });
    const child = Route.update({ getParentRoute: () => parent, path: '/books/$id/read', id: '/books/$id/read' });
    const history = createMemoryHistory({ initialEntries: [hostedBookSubjectHref(ids.post, 'en')] });
    const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
    const router = createRouter({
      routeTree: parent.addChildren([child]),
      history,
      defaultPendingMinMs: 0,
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      await router.load();
      root!.render(<RouterProvider router={router} />);
    });
    await settle();
    const find = (name: string) =>
      [...host.querySelectorAll<HTMLAnchorElement>('a')].find((anchor) =>
        name === 'prev' || name === 'next' ? anchor.rel === name : anchor.textContent === name,
      );
    const link = (name: string) => {
      const anchor = find(name);
      expect(anchor).toBeDefined();
      return anchor!;
    };
    expect(cursors).toEqual([null]);
    expect(find('prev')).toBeUndefined();
    const modified = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    await act(async () => link('next').dispatchEvent(modified));
    expect(modified.defaultPrevented).toBe(false);
    expect(cursors).toEqual([null]);
    await click(link('next'));
    expect(cursors).toEqual([null, illustrativeBookCursor]);
    expect(host.textContent).toContain(m.book_reader_catalogues_empty());
    expect(document.activeElement).toBe(host.querySelector('h1'));
    expect(new URL(link('prev').href).searchParams.has('cursor')).toBe(false);
    const more = link('next');
    await act(async () => {
      more.focus();
      more.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    });
    await settle();
    expect(cursors).toEqual([null, illustrativeBookCursor, illustrativeBookLastCursor]);
    expect(document.activeElement).not.toBe(host.querySelector('h1'));
    failedCursor = illustrativeBookCursor;
    await click(link('prev'));
    expect(host.textContent).toContain(m.book_reader_unavailable());
    expect(new URL(history.location.href, 'https://reader.test').searchParams.get('cursor')).toBe(
      illustrativeBookCursor,
    );
    await click(button(m.book_reader_retry()));
    expect(cursors.slice(-2)).toEqual([illustrativeBookCursor, illustrativeBookCursor]);
    expect(host.textContent).toContain(m.book_reader_catalogues_empty());
    await click(link('next'));
    const selected = host.querySelector<HTMLAnchorElement>('li a')!;
    const selectedUrl = new URL(selected.href);
    expect(selectedUrl.searchParams.get('release')).toBe(ids.release);
    expect(selectedUrl.searchParams.get('catalogueCursor')).toBe(illustrativeBookLastCursor);
    await click(selected);
    expect(publicationReads).toBe(1);
    expect(host.textContent).toContain('Part I · The journey');
    const beforeReturn = cursors.length;
    const returnLink = link(m.book_reader_catalogues_return());
    expect(new URL(returnLink.href).searchParams.get('cursor')).toBe(illustrativeBookLastCursor);
    await click(returnLink);
    expect(cursors).toHaveLength(beforeReturn + 1);
    expect(cursors.at(-1)).toBe(illustrativeBookLastCursor);
    expect(document.activeElement).toBe(host.querySelector('li a'));
    expect(new URL(link('prev').href).searchParams.get('cursor')).toBe(illustrativeBookCursor);
    await act(async () => {
      history.back();
    });
    await settle();
    expect(publicationReads).toBe(2);
    await act(async () => {
      history.forward();
    });
    await settle();
    expect(cursors).toHaveLength(beforeReturn + 2);
    unavailableBook = true;
    await click(host.querySelector<HTMLAnchorElement>('li a')!);
    expect(host.textContent).toContain(m.book_reader_denied());
    await click(link(m.book_reader_catalogues_return()));
    expect(cursors.at(-1)).toBe(illustrativeBookLastCursor);
    const navigation = hostedBookNavigationForRouter(router, client);
    navigation.retire(); // A direct/reloaded address has no predecessor evidence.
    await act(async () => {
      await router.invalidate();
    });
    await settle();
    expect(host.querySelector('li a')?.textContent).toBe(row.title);
    expect(find('prev')).toBeUndefined();
    expect(find(m.library_collections_first_page())).toBeDefined();
    expired = true;
    await act(async () => {
      await router.invalidate();
    });
    await settle();
    expect(host.textContent).toContain(m.book_reader_changed());
    expect(find('prev')).toBeUndefined();
    const beforeRetry = cursors.length;
    await click(button(m.book_reader_retry()));
    expect(cursors).toHaveLength(beforeRetry + 1);
    expect(cursors.at(-1)).toBe(illustrativeBookLastCursor);
    await click(link(m.library_collections_first_page()));
    expect(cursors.at(-1)).toBeNull();
    expect(find('prev')).toBeUndefined();
    expect(new URL(history.location.href, 'https://reader.test').searchParams.has('cursor')).toBe(false);
    failedCursor = null;
    await act(async () => {
      await router.invalidate();
    });
    await settle();
    expect(host.textContent).toContain(m.book_reader_unavailable());
    expect(find(m.library_collections_first_page())).toBeUndefined();
    await click(button(m.book_reader_retry()));
    expect(cursors.slice(-2)).toEqual([null, null]);
    expect(link('next')).toBeDefined();
    navigation.retire();
    await act(async () => root!.unmount());
    root = undefined;
  } finally {
    mock.module('../src/books/reader/native-visit', () => actualVisit);
    mock.module('../src/books/reader/native-read', () => actualRead);
  }
});

test('Book reading display persists locally without replacing exact content or reading another body', async () => {
  const book = createIllustrativeHostedBook();
  const admitted = await book.ready;
  const original = JSON.stringify(admitted.exactDocument);
  const source = observed(book.source);
  const address = await book.chapter();
  await mount(source, address);
  const article = await waitForChapter('The keeper opened the eastern shutters.');
  const document = article.querySelector('.post-reading-document');
  const content = document?.innerHTML;
  expect(article.dataset.size).toBe('18');
  expect(article.dataset.face).toBe('serif');
  expect(article.dataset.lineSpacing).toBe('standard');
  expect(article.dataset.paragraphSpacing).toBe('standard');
  await click(host.querySelector<HTMLButtonElement>(`button[aria-label="${m.book_reader_display_larger()}"]`)!);
  await click(button(m.book_reader_display_narrow()));
  await click(button(m.book_reader_display_sans()));
  await click(host.querySelector<HTMLElement>(`[role="switch"][aria-label="${m.book_reader_display_indent()}"]`)!);
  const displayGroup = (title: string) =>
    [...host.querySelectorAll('fieldset')].find((fieldset) => fieldset.querySelector('legend')?.textContent === title)!;
  const relaxed = (title: string) =>
    [...displayGroup(title).querySelectorAll('button')].find(
      (option) => option.textContent === m.book_reader_display_relaxed(),
    )!;
  await click(relaxed(m.book_reader_display_line_spacing()));
  expect(article.dataset.lineSpacing).toBe('relaxed');
  expect(article.dataset.paragraphSpacing).toBe('standard');
  await click(relaxed(m.book_reader_display_paragraph_spacing()));
  expect(article.dataset.paragraphSpacing).toBe('relaxed');
  expect(article.dataset.spacing).toBe('auto');
  expect(article.dataset.size).toBe('19');
  expect(article.dataset.width).toBe('narrow');
  expect(article.dataset.face).toBe('sans');
  expect(article.dataset.indent).toBe('true');
  expect(article.querySelector('.post-reading-document')).toBe(document);
  expect(document?.innerHTML).toBe(content);
  expect(JSON.stringify(admitted.exactDocument)).toBe(original);
  expect(source.read).toHaveBeenCalledTimes(1);
  expect(source.read.mock.calls[0]![0].address).toEqual(address);
  const saved = window.localStorage.getItem(bookDisplayStorageKey)!;
  expect(Object.keys(JSON.parse(saved)).sort()).toEqual([
    'face',
    'indent',
    'lineSpacing',
    'paragraphSpacing',
    'punctuation',
    'size',
    'spacing',
    'version',
    'width',
  ]);
  expect(saved).not.toContain(address.selection.occurrenceId);
  expect(saved).not.toContain(address.selection.body.sha256);

  await click(button(m.book_reader_layout_second()));
  expect(article.dataset.face).toBe('serif');
  await click(button(m.book_reader_display_wide()));
  expect(article.dataset.width).toBe('wide');
  expect(article.querySelector('.post-reading-document')).toBe(document);
  expect(source.read).toHaveBeenCalledTimes(1);
  expect(window.localStorage.getItem(bookDisplayStorageKey)).toBe(saved);
  expect(Object.keys(JSON.parse(window.localStorage.getItem(secondBookDisplayKey)!)).sort()).toEqual(
    Object.keys(JSON.parse(saved)).sort(),
  );
  expect(window.sessionStorage.getItem(bookDisplayTabKey)).toBe('second');

  await act(async () => root?.unmount());
  root = undefined;
  client.clear();
  host.remove();
  await mount(source, address);
  expect((await waitForChapter('The keeper opened the eastern shutters.')).dataset.width).toBe('wide');
  await click(button(m.book_reader_layout_main()));
  expect(host.querySelector('article')?.dataset.size).toBe('19');
  expect(host.querySelector('article')?.dataset.width).toBe('narrow');
  expect(host.querySelector('article')?.dataset.face).toBe('sans');
  expect(host.querySelector('article')?.dataset.lineSpacing).toBe('relaxed');
  expect(host.querySelector('article')?.dataset.paragraphSpacing).toBe('relaxed');
  await click(button(m.book_reader_display_reset()));
  expect(host.querySelector('article')?.dataset.size).toBe('18');
  expect(host.querySelector('article')?.dataset.face).toBe('serif');
  expect(host.querySelector('article')?.dataset.lineSpacing).toBe('standard');
  expect(host.querySelector('article')?.dataset.paragraphSpacing).toBe('standard');
  expect(JSON.stringify(admitted.exactDocument)).toBe(original);
});

test('changing the reading mode reflows the same article without opening the chapter again', async () => {
  const book = createIllustrativeHostedBook();
  const source = observed(book.source);
  await mount(source, await book.chapter());
  const article = await waitForChapter('The keeper opened the eastern shutters.');
  const sheet = article.closest('[data-slot="chapter-sheet"]')!;
  const controls = host.querySelector('[data-slot="book-display-settings"]')!;
  await click(controls.querySelector('summary')!);
  await click(button(m.book_reader_display_paged()));
  expect(sheet.getAttribute('data-paged')).toBe('true');
  expect(host.querySelector('article')).toBe(article);
  await click(button(m.book_reader_display_scroll()));
  expect(sheet.getAttribute('data-paged')).toBe('false');
  expect(host.querySelector('article')).toBe(article);
  expect(source.read).toHaveBeenCalledTimes(1);
});

test('Display choices preserve typography and discard obsolete navigation settings', () => {
  const saved = parseBookDisplay(JSON.stringify({ version: 1, size: 20, navigation: 'pinned' }));
  expect(saved.size).toBe(20);
  expect(saved).not.toHaveProperty('navigation');
  expect(parseBookDisplay(JSON.stringify({ version: 1, size: 24, face: 'serif' }))).toMatchObject({
    size: 24,
    face: 'serif',
    lineSpacing: 'standard',
    paragraphSpacing: 'standard',
  });
  expect(
    parseBookDisplay(JSON.stringify({ version: 1, lineSpacing: 'not-a-preset', paragraphSpacing: 'relaxed' })),
  ).toMatchObject({ lineSpacing: 'standard', paragraphSpacing: 'relaxed' });
});

test('Book reading display remains usable with blocked storage and bounds text size choices', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const source = observed(book.source);
  const priorStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Storage denied', 'SecurityError');
    },
  });
  try {
    await mount(source, await book.chapter());
    await waitForChapter('The keeper opened the eastern shutters.');
    expect(host.textContent).toContain(m.book_reader_display_unavailable());
    const smaller = host.querySelector<HTMLButtonElement>(`button[aria-label="${m.book_reader_display_smaller()}"]`)!;
    const larger = host.querySelector<HTMLButtonElement>(`button[aria-label="${m.book_reader_display_larger()}"]`)!;
    for (let index = 0; index < 20; index++) await click(larger);
    expect(host.querySelector('article')?.dataset.size).toBe('32');
    expect(larger.disabled).toBe(true);
    for (let index = 0; index < 20; index++) await click(smaller);
    expect(host.querySelector('article')?.dataset.size).toBe('12');
    expect(smaller.disabled).toBe(true);
    expect(source.read).toHaveBeenCalledTimes(1);
    expect(host.querySelector('article')?.textContent).toContain('The keeper opened the eastern shutters.');
    expect(host.textContent).toContain(m.book_reader_display_unavailable());
  } finally {
    if (priorStorage) Object.defineProperty(window, 'localStorage', priorStorage);
    else Reflect.deleteProperty(window, 'localStorage');
  }
});

test('Automatic chapter language can supersede a pending list of translations', async () => {
  const book = createIllustrativeHostedBook();
  const address = await book.chapter();
  type LanguageSource = import('@rezics/reader').BookLanguageSource;
  const pending = Promise.withResolvers<Awaited<ReturnType<LanguageSource['list']>>>();
  const list = mock<LanguageSource['list']>(() => pending.promise);
  const select = mock<LanguageSource['select']>(async () => ({
    state: 'ready',
    value: { address, language: null, title: 'Dawn / 黎明' },
  }));
  const source = observed({ ...book.source, languages: { list, select } });
  await mount(source, address);
  await waitForChapter('The keeper opened the eastern shutters.');
  const panel = host.querySelector<HTMLDetailsElement>('[data-slot="book-language-controls"]')!;
  await click(panel.querySelector('summary')!);
  const attempt = await waitForReader(() => list.mock.calls[0], 'pending translation list');
  const automatic = [...panel.querySelectorAll('button')].find(
    (entry) => entry.textContent === m.book_reader_language_automatic(),
  )!;
  expect(automatic.disabled).toBe(false);
  await click(automatic);
  expect(attempt[2].aborted).toBe(true);
  expect(select).toHaveBeenCalledTimes(1);
  await waitForChapter('The keeper opened the eastern shutters.');
  expect(source.read.mock.calls[1]![0].address.languagePreference?.language).toBeNull();
  await act(async () => pending.resolve({ state: 'ready', value: { choices: [], nextCursor: null } }));
  expect(host.querySelector('[data-slot="book-language-controls"] p[role="status"]')).toBeNull();
  expect(source.read).toHaveBeenCalledTimes(2);
});

test('Book language choice mints an exact body address while Automatic and chapter navigation preserve independent preference', async () => {
  const { fromPlainText, serializeDocument } = await import('@rezics/document');
  const { hostedBookAddressHref, parseHostedBookSearch } = await import('../src/books/reader/address');
  const { observeHostedBookVisit } = await import('../src/books/reader/visit');
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const original = await book.chapter();
  const body = fromPlainText('Le gardien ouvre les volets. Ce texte français est un corps publié distinct.');
  const bytes = new TextEncoder().encode(serializeDocument(body));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(hash), (part) => part.toString(16).padStart(2, '0')).join('');
  const french = {
    ...original,
    selection: {
      occurrenceId: ids.first,
      bodyLanguage: 'fr',
      body: {
        postId: ids.harborPost,
        revisionId: ids.harborRevision,
        sha256,
      },
    },
  };
  const selectFrench = (query: import('../src/books/reader/native-api').HostedQuery) =>
    query.language === 'fr' ||
    (!query.targetPostId && !query.language && query.preferredLanguages?.split(',').includes('fr'));
  const metadata = mock(
    async (id: string, occurrence: string, query: import('../src/books/reader/native-api').HostedQuery) => {
      const value = await api.metadata(id, occurrence, query);
      if (value.state !== 'ready' || occurrence !== ids.first || !selectFrench(query)) return value;
      return {
        state: 'ready' as const,
        value: {
          ...value.value,
          occurrence: {
            ...value.value.occurrence,
            availability: 'available' as const,
            kind: 'chapter' as const,
            title: 'Les volets',
            selectedLanguage: 'fr',
            target: { threadId: ids.thread, ...french.selection.body },
          },
        },
      };
    },
  );
  const exact = mock(
    async (id: string, occurrence: string, query: import('../src/books/reader/native-api').HostedQuery) => {
      const value = await api.resolve(id, occurrence, query);
      if (value.state !== 'ready') return value;
      if (query.language !== 'fr')
        return { state: 'ready' as const, value: { ...value.value, selectedLanguage: null } };
      expect(query).toMatchObject({
        targetPostId: ids.harborPost,
        targetRevisionId: ids.harborRevision,
        targetSha256: sha256,
      });
      const head = await metadata(id, occurrence, query);
      if (head.state !== 'ready') return head;
      return {
        state: 'ready' as const,
        value: {
          ...head.value,
          selectedLanguage: 'fr',
          document: {
            encoding: 'base64' as const,
            canonicalBytes: btoa(String.fromCharCode(...bytes)),
            sha256,
            authorId: ids.author,
            licence: 'CC-BY-4.0',
          },
        },
      };
    },
  );
  const native = { ...api, metadata, body: exact };
  const languages: import('../src/books/reader/languages').BookLanguageSource = {
    list: mock(async () => ({
      state: 'ready',
      value: { choices: [{ language: 'fr', title: 'Les volets', selection: french.selection }], nextCursor: null },
    })),
    select: mock(async (_address, preference) => ({
      state: 'ready',
      value: {
        address: preference.language === 'fr' ? french : original,
        language: preference.language === 'fr' ? 'fr' : null,
        title: preference.language === 'fr' ? 'Les volets' : 'Dawn / 黎明',
      },
    })),
  };
  const source = {
    ...book.source,
    languages,
    read: mock((request: BookReadRequest, signal: AbortSignal) =>
      readHostedBook(native, request, 'Published book', signal),
    ),
  };
  const render = await mount(source, original, {
    hrefForAddress: (address, origin) => hostedBookAddressHref(address, 'en', origin),
  });
  await click(
    await waitForReader(
      () => host.querySelector<HTMLElement>('[data-slot="book-language-controls"] summary'),
      'chapter language disclosure',
    ),
  );
  expect(languages.list).toHaveBeenCalledTimes(1);
  const frenchChoice = () => {
    const choice = host.querySelector('[data-slot="book-language-controls"] button [lang="fr"]')?.closest('button');
    expect(choice?.querySelector('bdi')?.textContent).toBe('French');
    expect(choice?.querySelector('[lang="fr"]')?.textContent).toBe('Les volets');
    return choice!;
  };
  await click(frenchChoice());
  expect((await waitForChapter('Le gardien ouvre les volets.')).getAttribute('lang')).toBe('fr');
  expect(host.getAttribute('lang')).not.toBe('fr');
  const selected = source.read.mock.calls.at(-1)![0].address;
  expect(selected.selection).toEqual(french.selection);
  expect(selected.languagePreference?.language).toBe('fr');
  const next = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((link) =>
    link.textContent?.startsWith(m.book_reader_next()),
  )!;
  const nextSearch = parseHostedBookSearch(Object.fromEntries(new URL(next.href).searchParams));
  expect(nextSearch.language).toBe('fr');
  const exactHref = hostedBookAddressHref(selected, 'en');
  const search = parseHostedBookSearch(Object.fromEntries(new URL(exactHref, 'https://reader.test').searchParams));
  expect(search.bodyLanguage).toBe('fr');
  expect(search.bodySha256).toBe(sha256);
  const restored = await observeHostedBookVisit(
    native,
    { catalogueId: ids.catalogue, locale: 'en', search },
    { kind: 'anonymous' },
    'Book',
  );
  expect(restored.state === 'ready' && restored.address.selection).toEqual(french.selection);
  const languagePanel = host.querySelector<HTMLDetailsElement>('[data-slot="book-language-controls"]')!;
  await click(languagePanel.querySelector('summary')!);
  expect(languagePanel.open).toBe(true);
  // Display settings also has an Automatic option, for text direction rather than chapter language.
  const automatic = [...languagePanel.querySelectorAll('button')].find(
    (element) => element.textContent === m.book_reader_language_automatic(),
  );
  expect(automatic).toBeDefined();
  expect(automatic!.getAttribute('aria-pressed')).toBe('false');
  expect(frenchChoice().getAttribute('aria-pressed')).toBe('true');
  await click(automatic!);
  expect(source.read.mock.calls.at(-1)![0].address.languagePreference?.language).toBeNull();
  await waitForChapter('The keeper opened the eastern shutters.');
  await render({ address: selected });
  await waitForChapter('Le gardien ouvre les volets.');
  expect(source.read.mock.calls.at(-1)![0].address.selection).toEqual(french.selection);

  // A pinned French body can be read with Automatic or with no preference in the address.
  for (const preference of [{ language: null, preferredLanguages: ['fr'] }, undefined]) {
    await render({ address: { ...french, ...(preference ? { languagePreference: preference } : {}) } });
    await waitForChapter('Le gardien ouvre les volets.');
    const panel = host.querySelector<HTMLDetailsElement>('[data-slot="book-language-controls"]')!;
    if (!panel.open) await click(panel.querySelector('summary')!);
    const auto = [...panel.querySelectorAll('button')].find(
      (item) => item.textContent === m.book_reader_language_automatic(),
    );
    expect(auto?.getAttribute('aria-pressed')).toBe(String(preference !== undefined));
    expect(frenchChoice().getAttribute('aria-pressed')).toBe('false');
    expect(panel.textContent).toContain(m.book_reader_language_served({ language: 'French' }));
  }
});

test('Book language metadata pages replace sparsely and retired requests cannot restore private language choices', async () => {
  const book = createIllustrativeHostedBook();
  await book.ready;
  const address = await book.chapter();
  const pending =
    deferred<
      import('../src/books/reader/languages').BookLanguageResult<
        import('../src/books/reader/languages').BookLanguagePage
      >
    >();
  let fail = true;
  const list = mock(async (_address: typeof address, cursor: string | null) => {
    if (cursor === null) return { state: 'ready' as const, value: { choices: [], nextCursor: 'language-page-2' } };
    if (fail) {
      fail = false;
      return { state: 'unavailable' as const };
    }
    return pending.promise;
  });
  const source = { ...book.source, languages: { list, select: mock(async () => ({ state: 'unavailable' as const })) } };
  await mount(source, address);
  await click(
    await waitForReader(
      () => host.querySelector<HTMLElement>('[data-slot="book-language-controls"] summary'),
      'chapter language disclosure',
    ),
  );
  expect(host.textContent).toContain(m.book_reader_language_empty());
  const panel = host.querySelector('[data-slot="book-language-controls"]')!;
  await click(panel.querySelector<HTMLButtonElement>('[data-page-direction="next"]')!);
  expect(panel.querySelector('[aria-current="page"]')).toBeNull();
  await click(button(m.book_reader_language_retry()));
  expect(list.mock.calls.map(([, cursor]) => cursor)).toEqual([null, 'language-page-2', 'language-page-2']);
  await act(async () =>
    client.setQueryData(['session'], { state: 'signed-in', subject: ids.author, csrfToken: 'replacement' }),
  );
  await act(async () =>
    pending.resolve({
      state: 'ready',
      value: {
        choices: [
          { language: 'fr', title: 'Private delayed label', selection: { ...address.selection, bodyLanguage: 'fr' } },
        ],
        nextCursor: null,
      },
    }),
  );
  expect(host.textContent).not.toContain('Private delayed label');
  expect(host.querySelector('[data-slot="book-language-controls"]')).toBeNull();
});

test('language choice distinguishes a withheld frozen occurrence from another chapter or catalogue', async () => {
  const kernel = await import('../src/kernel/client');
  const { readNativeHostedBookLanguages } = await import('../src/books/reader/native-languages');
  const book = createIllustrativeHostedBook('moved');
  const address = await book.chapter();
  const { api } = await book.ready;
  const head = await api.catalogue(ids.catalogue, { kind: 'publication' });
  if (head.state !== 'ready') throw new Error('Expected the corrected publication');
  const calls: URL[] = [];
  let catalogueId: string = ids.catalogue;
  let occurrenceId: string = ids.first;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url);
      if (url.pathname.endsWith('/metadata'))
        return Response.json({
          catalogueId: ids.catalogue,
          kind: 'publication',
          revisionId: ids.release,
          sourceRevisionId: ids.structure,
          occurrence: { occurrenceId, kind: 'chapter', parentId: ids.nested, position: 0, availability: 'unavailable' },
        });
      return Response.json({ ...head.value, catalogueId });
    },
  });
  const origin = spyOn(kernel, 'hasKernelOrigin').mockReturnValue(true);
  const transport = spyOn(kernel, 'kernelClient').mockReturnValue(client);
  const select = () =>
    readNativeHostedBookLanguages({
      data: {
        address,
        locale: 'en',
        viewer: { kind: 'anonymous' },
        currentReleaseRevisionId: ids.currentRelease,
        currentStructureRevisionId: ids.currentStructure,
        operation: { kind: 'select', preference: { language: 'fr', preferredLanguages: ['en'] } },
      },
    });
  try {
    expect(await select()).toEqual({ state: 'denied' });
    expect(calls[1]!.pathname).toBe(`/v1/hostedCatalogues/${ids.catalogue}/occurrences/${ids.first}/metadata`);
    expect(Object.fromEntries(calls[1]!.searchParams)).toEqual({
      kind: 'publication',
      revisionId: ids.release,
      language: 'fr',
      preferredLanguages: 'en',
    });
    occurrenceId = ids.reused;
    expect(await select()).toEqual({ state: 'changed' });
    calls.length = 0;
    occurrenceId = ids.first;
    catalogueId = ids.subject;
    expect(await select()).toEqual({ state: 'changed' });
    expect(calls.map((url) => url.pathname)).toEqual([`/v1/hostedCatalogues/${ids.catalogue}`]);
  } finally {
    transport.mockRestore();
    origin.mockRestore();
  }
});

test('a concealed current placement preserves the exact translation until its body is withheld', async () => {
  const book = createIllustrativeHostedBook('moved');
  const { api, first } = await book.ready;
  const { exact, exactDocument, document } = await translatedPost();
  const chapter = await book.chapter();
  const address = { ...chapter, selection: { ...chapter.selection, body: exact, bodyLanguage: 'zh-Hans' } };
  const signal = new AbortController().signal;
  const calls: URL[] = [];
  let disclosure: 'available' | 'withdrawn' | 'interrupted' = 'available';
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new URL(new Request(input, init).url));
      if (disclosure === 'interrupted') return new Response(null, { status: 503 });
      const visible = disclosure === 'available';
      return Response.json({
        catalogueId: ids.catalogue,
        kind: 'publication',
        revisionId: ids.release,
        sourceRevisionId: ids.structure,
        occurrence: visible
          ? { ...first, title: '渡轮', target: { threadId: ids.thread, ...exact }, selectedLanguage: 'zh-Hans' }
          : {
              occurrenceId: ids.first,
              kind: 'chapter',
              parentId: ids.nested,
              position: 0,
              availability: 'unavailable',
            },
        selectedLanguage: visible ? 'zh-Hans' : null,
        document: visible ? exactDocument : null,
      });
    },
  });
  const body = createHostedCatalogueApi(client, null, signal).body!;
  const metadata = mock(async (...args: Parameters<typeof api.metadata>) =>
    args[1] === ids.first && args[2].revisionId === ids.currentRelease
      ? { state: 'denied' as const }
      : api.metadata(...args),
  );
  const request: BookReadRequest = { address, locale: 'en', limit: 40, ancestorLimit: 24 };
  const read = () => readHostedBook({ ...api, body, metadata }, request, 'Book', signal);
  const visible = await read();
  expect(visible.state).toBe('ready');
  if (visible.state !== 'ready' || visible.page.kind !== 'chapter')
    throw new Error('Expected the independently admitted exact body');
  expect(visible.page.address).toEqual(address);
  expect(visible.page.currentLocationUnavailable).toBe(true);
  expect(visible.page.contents.parentOccurrenceId).toBe(ids.nested);
  expect(visible.page.body.document).toEqual(document);
  // A revoked Post still returns a successful HTTP response, with no title or bytes. Never try the default.
  disclosure = 'withdrawn';
  expect(await read()).toEqual({ state: 'denied' });
  disclosure = 'interrupted';
  expect(await read()).toEqual({ state: 'unavailable' });
  expect(calls).toHaveLength(3);
  for (const url of calls) {
    expect(url.pathname).toBe(`/v1/hostedCatalogues/${ids.catalogue}/occurrences/${ids.first}/body`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      kind: 'publication',
      revisionId: ids.release,
      language: 'zh-Hans',
      targetPostId: exact.postId,
      targetRevisionId: exact.revisionId,
      targetSha256: exactDocument.sha256,
    });
  }
});
