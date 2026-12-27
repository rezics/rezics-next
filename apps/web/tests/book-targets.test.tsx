import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { installPostReadingDom } from './post-reading-dom';
import type { BookChapterDestination } from '../src/zones/book-targets';
import type { HostedBookVisitInput } from '../src/books/reader/address';
import type { HostedBookVisit } from '../src/books/reader/visit';
import type { BookReadRequest, BookReadResult } from '../src/books/reader/source';
import * as start from '../.storybook/react-start';

const dom = installPostReadingDom();
const extra = ['NodeFilter', 'MouseEvent', 'PointerEvent', 'HTMLInputElement', 'HTMLTextAreaElement'] as const;
const previous = extra.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
for (const key of extra) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
const actualStart = await import('@tanstack/react-start');
const actualServer = await import('@tanstack/react-start/server');
mock.module('@tanstack/react-start', () => ({ ...actualStart, ...start }));
mock.module('@tanstack/react-start/server', () => ({ ...actualServer, ...start }));
mock.module('cloudflare:workers', () => ({ env: {} }));
const { createRoot } = await import('react-dom/client');
const { createIllustrativeHostedBook, illustrativeBookIds: ids } =
  await import('../src/books/reader/illustrative-source');
const { observeHostedBookVisit } = await import('../src/books/reader/visit');
const book = createIllustrativeHostedBook();
const { api } = await book.ready;
const { selection } = await book.chapter();
const target = {
  workId: ids.author,
  title: 'The observatory',
  catalogueId: ids.catalogue,
  releaseRevisionId: ids.release,
  occurrenceId: ids.first,
  language: null,
  targetPostId: ids.post,
  targetRevisionId: selection.body.revisionId,
  targetSha256: selection.body.sha256,
} satisfies BookChapterDestination;
const common = { locale: 'en', workTitle: 'Night sky', workHref: '/en/zones/books/subjects/' + target.workId } as const;
const admit = (input: HostedBookVisitInput) => observeHostedBookVisit(api, input, { kind: 'anonymous' }, 'Publication');
const visit = mock<(input: HostedBookVisitInput) => Promise<HostedBookVisit>>(admit);
const body = mock<(request: BookReadRequest, signal: AbortSignal) => Promise<BookReadResult>>(book.source.read);
const native = await import('../src/books/reader/native-read');
mock.module('../src/books/reader/native-visit', () => ({
  readHostedBookVisit: ({ data }: { data: HostedBookVisitInput }) => visit(data),
}));
mock.module('../src/books/reader/native-read', () => ({
  ...native,
  readNativeHostedBook: ({ data, signal }: { data: { request: BookReadRequest }; signal: AbortSignal }) =>
    body(data.request, signal),
}));
const { takeListOrigin } = await import('../src/zones/reading-origin');
const { bookChapterReader, BookChapterTarget, BookReviewTarget } = await import('../src/zones/book-targets');
const { m } = await import('../src/paraglide/messages.js');
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
let host: HTMLElement;
beforeEach(() => {
  client = new QueryClient();
  host = document.body.appendChild(document.createElement('main'));
  root = createRoot(host);
  visit.mockClear();
  body.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  document.body.replaceChildren();
});
afterAll(async () => {
  mock.restore();
  extra.forEach((key, index) => {
    const descriptor = previous[index];
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  });
  await dom.restore();
});

async function render(node: ReactNode) {
  await act(async () => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
}
const chapter = (row: BookChapterDestination = target) => (
  <BookChapterTarget {...common} target={row}>
    Editorial note
  </BookChapterTarget>
);
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const triggers = () => host.querySelectorAll<HTMLButtonElement>('button');
async function activate(button: HTMLButtonElement) {
  await act(async () => {
    button.focus();
    button.click();
  });
}
async function settle() {
  await act(async () => {
    await Bun.sleep(35);
  });
}

test('approved review and chapter destinations keep distinct scoped work links, without eager reads', async () => {
  await render(
    <>
      {chapter({ ...target, language: 'ja', editionId: ids.part })}
      <BookReviewTarget
        {...common}
        workId={target.workId}
        author="Reader"
        excerpt="An approved passage"
        threadId={ids.thread}
      />
    </>,
  );
  const links = [...host.querySelectorAll('a')];
  expect(links.map((link) => link.textContent)).toEqual([target.title, common.workTitle, 'Reader', common.workTitle]);
  expect(host.textContent).toContain('An approved passage');
  const address = new URL(links[0]!.href);
  expect(address.pathname).toBe('/en/books/' + ids.catalogue + '/read');
  expect(Object.fromEntries(address.searchParams)).toEqual({
    view: 'chapter',
    release: ids.release,
    subject: ids.part,
    occurrence: ids.first,
    bodyLanguage: 'ja',
    bodyPost: ids.post,
    bodyRevision: ids.revision,
    bodySha256: selection.body.sha256,
  });
  expect(links[2]!.pathname).toBe('/en/threads/' + ids.thread);
  for (const i of [1, 3]) expect(links[i]!.getAttribute('href')).toBe(common.workHref);
  triggers()[0]!.focus();
  expect(visit).not.toHaveBeenCalled();
  expect(body).not.toHaveBeenCalled();
  await render(
    <>
      {chapter({ ...target, targetSha256: '' })}
      {chapter({ ...target, releaseRevisionId: '' })}
      {chapter({ ...target, language: 'bad tag' })}
      {chapter({ ...target, language: '' })}
      <BookReviewTarget {...common} workId={target.workId} title="Review" threadId="" />
    </>,
  );
  expect(host.textContent).toBe('');
});

test('a serial cover previews its pinned opening and keeps the same return row from the dialog', async () => {
  const reader = bookChapterReader({ ...target, editionId: null }, common.locale)!;
  await render(
    <section data-book-section="serials">
      <div data-book-row={reader.selection.occurrenceId}>
        <a href={common.workHref}>{common.workTitle}</a>
        <BookChapterTarget onCover reader={reader} workTitle={common.workTitle} />
      </div>
    </section>,
  );
  const opening = host.querySelector<HTMLAnchorElement>('a[data-book-target]')!;
  const preview = triggers()[0]!;
  preview.focus();
  expect(visit).not.toHaveBeenCalled();
  await activate(preview);
  await settle();
  expect(visit.mock.calls[0]![0]).toEqual(reader.input);
  expect(body.mock.calls[0]![0].address).toEqual(await book.chapter());
  const full = [...dialog()!.querySelectorAll('a')].find((link) => link.href === opening.href)!;
  document.addEventListener('click', (event) => event.preventDefault(), { once: true });
  await act(async () => full.click());
  expect(takeListOrigin(host)).toEqual({
    section: 'serials',
    row: ids.first,
    target: opening.dataset.bookTarget,
  });
  await activate(dialog()!.querySelector('button')!);
  await settle();
  expect(document.activeElement).toBe(preview);
  visit.mockResolvedValueOnce({ state: 'denied' });
  await activate(preview);
  await settle();
  expect(host.querySelector('a[data-book-target]')).toBeNull();
  expect(host.querySelector('a')?.getAttribute('href')).toBe(common.workHref);
  expect(triggers()).toHaveLength(0);
});

test('a manuscript preview requires admission for the document even when a Post shares its ID and bytes', async () => {
  const { targetPostId, ...fields } = target;
  const manuscript = { ...fields, targetDocumentId: targetPostId };
  await render(chapter(manuscript));
  const link = new URL(host.querySelector('a')!.href);
  expect(link.searchParams.get('bodyDocument')).toBe(targetPostId);
  expect(link.searchParams.has('bodyPost')).toBe(false);
  expect(visit).not.toHaveBeenCalled();
  const post = await admit({
    catalogueId: ids.catalogue,
    locale: 'en',
    search: { view: 'chapter', release: ids.release, subject: target.workId, occurrence: ids.first },
  });
  if (post.state !== 'ready' || post.address.kind !== 'chapter') throw new Error('Expected chapter');
  visit.mockResolvedValueOnce(post);
  await activate(triggers()[0]!);
  await settle();
  expect(body).not.toHaveBeenCalled();
  expect(host.querySelector('a')).toBeNull();
  expect(document.body.textContent).not.toContain('Editorial note');

  await render(null);
  await render(chapter(manuscript));
  const address = {
    ...post.address,
    selection: {
      occurrenceId: ids.first,
      body: { documentId: targetPostId, revisionId: ids.revision, sha256: selection.body.sha256 },
    },
  };
  visit.mockResolvedValueOnce({ ...post, address });
  body.mockResolvedValueOnce({ state: 'denied' });
  await activate(triggers()[0]!);
  await settle();
  expect(body).toHaveBeenCalledTimes(1);
  expect(body.mock.calls[0]![0].address).toEqual(address);
  expect(host.querySelector('a')).toBeNull();
  expect(document.body.textContent).not.toContain('The keeper opened');
});

for (const width of [390, 1280]) {
  test(`explicit sample at ${width}px reads only its occurrence, closes, restores focus and rechecks the second release`, async () => {
    dom.window.happyDOM.setWindowSize({ width, height: 844 });
    const second = { ...target, occurrenceId: ids.reused, title: 'Second placement' };
    await render(
      <>
        {chapter()}
        {chapter(second)}
      </>,
    );
    const [first, next] = [...triggers()];
    await activate(first!);
    await settle();
    expect(body).toHaveBeenCalledTimes(1);
    expect(body.mock.calls[0]![0].address).toEqual(await book.chapter());
    expect(dialog()?.querySelector('article')?.textContent).toContain('The keeper opened');
    if (width === 390) await activate(dialog()!.querySelector('button')!);
    else
      await act(async () => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    await settle();
    expect(document.body.textContent).not.toContain('The keeper opened');
    expect(document.activeElement === first).toBe(true);
    visit.mockResolvedValueOnce({ state: 'denied' });
    await activate(next!);
    await settle();
    expect(visit.mock.calls[1]![0].search.occurrence).toBe(ids.reused);
    expect(body).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain(second.title);
    expect(dialog()?.textContent).toContain(m.book_reader_changed({}, { locale: 'en' }));
    expect(host.querySelectorAll('a')).toHaveLength(2);
  });
}

test('a changed release, translation, body revision or digest cannot activate an alternate chapter', async () => {
  const moved = await createIllustrativeHostedBook('moved').ready;
  visit.mockImplementationOnce((input) => observeHostedBookVisit(moved.api, input, { kind: 'anonymous' }, 'Moved'));
  for (const patch of [
    {},
    { language: 'ja' },
    { targetRevisionId: ids.nightRevision },
    { targetSha256: 'a'.repeat(64) },
  ]) {
    await render(chapter({ ...target, ...patch }));
    await activate(triggers()[0]!);
    await settle();
    expect(document.body.textContent).not.toContain('Editorial note');
    expect(host.querySelector('a') === null).toBe(true);
  }
  expect(body).not.toHaveBeenCalled();
});

test('a late admission cannot dispatch after replacement, and a viewer change retires a mounted body', async () => {
  const pending = Promise.withResolvers<HostedBookVisit>();
  visit.mockReturnValueOnce(pending.promise);
  await render(chapter());
  await activate(triggers()[0]!);
  await render(chapter({ ...target, occurrenceId: ids.reused }));
  await act(async () => pending.resolve(await admit(visit.mock.calls[0]![0])));
  expect(body).not.toHaveBeenCalled();
  await activate(triggers()[0]!);
  await settle();
  expect(dialog()?.textContent).toContain('The keeper opened');
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out' });
  });
  expect(document.body.textContent).not.toContain('The keeper opened');
  expect(body.mock.calls[0]![1].aborted).toBe(true);
});

test('dismissal retires a pending body and a new denial hides the row even if the first request resolves last', async () => {
  const pending = Promise.withResolvers<BookReadResult>();
  body.mockReturnValueOnce(pending.promise);
  await render(chapter());
  await activate(triggers()[0]!);
  await settle();
  await activate(dialog()!.querySelector('button')!);
  await settle();
  body.mockResolvedValueOnce({ state: 'denied' });
  await activate(triggers()[0]!);
  await settle();
  await act(async () => pending.resolve(await book.source.read(body.mock.calls[0]![0], new AbortController().signal)));
  expect(visit).toHaveBeenCalledTimes(2);
  expect(body.mock.calls[0]![1].aborted).toBe(true);
  expect(document.body.textContent).not.toContain('The keeper opened');
  expect(document.body.textContent).not.toContain('Editorial note');
});
