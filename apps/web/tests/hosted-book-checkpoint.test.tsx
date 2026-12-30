import { closeResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { act, startTransition, StrictMode, Suspense } from 'react';
import type { Root } from 'react-dom/client';
import { Window } from 'happy-dom';
import * as start from '../.storybook/react-start';
import { createCheckpointPosition } from '../src/books/reader/checkpoint-position';
import type { HostedBookCheckpointProps } from '../src/books/reader/checkpoint';
import type { CheckpointView, CheckpointWrite } from '../src/books/reader/checkpoint-api';
import type { CheckpointDispatch, CheckpointTransport } from '../src/books/reader/checkpoint-intent';
import type { CheckpointObservation } from '../src/books/reader/native-checkpoint';
import type { BookChapterPage } from '../src/books/reader/source';

const window = new Window({ url: 'https://reader.test/en/' });
const restoreDomGlobals = installLayoutGlobals(window);
const actualStart = await import('@tanstack/react-start');
const actualServer = await import('@tanstack/react-start/server');
mock.module('@tanstack/react-start', () => ({ ...actualStart, ...start }));
mock.module('@tanstack/react-start/server', () => ({ ...actualServer, ...start }));
mock.module('cloudflare:workers', () => ({ env: {} }));
const { createRoot } = await import('react-dom/client');
const { HostedBookCheckpoint } = await import('../src/books/reader/checkpoint');
const { ReadingBookmarks } = await import('../src/books/reader/reading-bookmarks');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const page: BookChapterPage = {
  kind: 'chapter',
  title: 'Original chapter',
  publicationTitle: 'Book',
  currentStructureRevisionId: id(2),
  ancestors: [],
  language: 'en',
  direction: 'ltr',
  address: {
    kind: 'chapter',
    publication: { id: id(1), structureRevisionId: id(2), releaseRevisionId: id(3) },
    selection: { occurrenceId: id(4), body: { postId: id(5), revisionId: id(6), sha256: 'a'.repeat(64) } },
  },
  body: { document: { version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content: [] } } },
  contents: {
    kind: 'contents',
    publication: { id: id(1), structureRevisionId: id(2), releaseRevisionId: id(3) },
    parentOccurrenceId: null,
    cursor: null,
    selection: null,
  },
  previous: { state: 'end' },
  next: { state: 'end' },
};
const saved: Extract<CheckpointView, { state: 'saved' }> = {
  state: 'saved',
  subjectId: id(7),
  revision: '7',
  address: {
    catalogueId: id(1),
    publicationRevisionId: id(3),
    occurrenceId: id(4),
    targetPostId: id(5),
    targetRevisionId: id(6),
    targetSha256: 'a'.repeat(64),
    documentPosition: { blockId: 'before', offset: 73 },
  },
  resume: { availability: 'available', title: 'Previously saved chapter', targetPostId: id(5) },
};
const none: CheckpointView = { state: 'none', subjectId: id(7), revision: '0' };
const observation = (value: CheckpointView = saved): CheckpointObservation => ({
  state: 'ready',
  value,
  csrfToken: 'original-csrf',
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
function acknowledgement(request: CheckpointDispatch): CheckpointWrite {
  const revision = String(BigInt(request.data.command.expectedRevision) + 1n);
  return {
    state: 'ready',
    value:
      request.data.command.kind === 'clear'
        ? { ...none, revision }
        : {
            ...saved,
            revision,
            address: request.data.command.address,
          },
  };
}
let root: Root | undefined;
let host: HTMLDivElement;
let props: HostedBookCheckpointProps;
async function render(patch: Partial<HostedBookCheckpointProps> = {}, strict = false) {
  props = { ...props, ...patch };
  await act(async () => {
    const component = (
      <ReadingBookmarks
        groupName="reading"
        locale={props.locale}
        beforeOpen={() => {}}
        checkpoint={<HostedBookCheckpoint {...props} />}
        bookmarks={null}
      />
    );
    root!.render(strict ? <StrictMode>{component}</StrictMode> : component);
  });
}
async function mount(transport: CheckpointTransport, strict = false) {
  setLocale('en', { reload: false });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  props = {
    subjectId: id(7),
    viewer: id(8),
    page,
    locale: 'en',
    isCurrent: () => true,
    reload: mock(() => {}),
    position: {
      capture: mock(() => ({ blockId: 'visible', offset: 0 })),
      restore: mock(() => {}),
      hasAnchor: mock(() => true),
      reveal: mock(() => true),
    },
    transport,
  };
  await render({}, strict);
  const trigger = host.querySelector<HTMLElement>('[data-slot="checkpoint-panel"] > summary')!;
  expect(trigger.getAttribute('aria-label')).toBe(m.book_reader_bookmarks_title());
  await click(trigger);
}
function button(label: string) {
  const found = [...host.querySelectorAll('button')].find((value) => value.textContent === label);
  expect(found).toBeDefined();
  return found!;
}
async function click(element: HTMLElement) {
  await act(async () => {
    element.focus();
    element.click();
  });
}
async function clearControl() {
  const { within } = await import('@testing-library/dom');
  const panelTrigger = host.querySelector<HTMLElement>('[data-slot="checkpoint-panel"]:not([open]) > summary');
  if (panelTrigger) await click(panelTrigger);
  await click(within(host).getByRole('button', { name: m.book_reader_checkpoint_details() }));
  const panel = await within(host.ownerDocument.body).findByRole('dialog', {
    name: m.book_reader_checkpoint_details(),
  });
  expect(panel.textContent).toContain(m.book_reader_checkpoint_clear_scope());
  const clear = within(panel).getByRole<HTMLButtonElement>('button', { name: m.book_reader_checkpoint_clear() });
  return { clear, panel };
}
async function clearCheckpoint() {
  await click((await clearControl()).clear);
}

test('resume reveals the admitted block in place, keeping the link and its public return for other tabs', async () => {
  const write = mock(async () => ({ state: 'uncertain' as const }));
  await mount({ read: async () => observation(), write });
  await render({ catalogueReturn: { subjectId: id(7), cursor: 'origin' } });
  const resume = host.querySelector('a')!;
  const href = new URL(resume.href);
  expect(href.searchParams.get('catalogueCursor')).toBe('origin');
  expect(href.searchParams.has('blockId')).toBe(false);
  await click(resume);
  expect(host.querySelector<HTMLDetailsElement>('[data-slot="checkpoint-panel"]')!.open).toBe(false);
  expect(props.position.reveal).toHaveBeenCalledWith(saved.address.documentPosition, host.querySelector('section'), {
    focus: true,
  });
  expect(write).not.toHaveBeenCalled();
});

test('a chapter-only save never claims to have saved a passage', async () => {
  await mount({ read: async () => observation(none), write: async (request) => acknowledgement(request) });
  props.position.capture = () => null;
  await click(button(m.book_reader_checkpoint_save()));
  expect(host.textContent).toContain(m.book_reader_checkpoint_chapter_only());
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_saved());
});

test('a suspended chapter replacement leaves Save available on the committed chapter', async () => {
  const recovered: CheckpointView = {
    ...saved,
    revision: '8',
    address: { ...saved.address, documentPosition: { blockId: 'visible', offset: 0 } },
  };
  const read = mock(async () => observation(write.mock.calls.length ? recovered : saved));
  const write = mock(async (request: CheckpointDispatch) => acknowledgement(request));
  await mount({ read, write });

  const replacement: BookChapterPage = {
    ...page,
    title: 'Pending chapter',
    address: { ...page.address, selection: { ...page.address.selection, occurrenceId: id(41) } },
  };
  const pending = deferred<void>();
  const attempted = mock(() => {});
  function WaitForChapter() {
    attempted();
    throw pending.promise;
  }
  function tree(chapter: BookChapterPage, waiting = false) {
    return (
      <Suspense fallback={<p>Opening another chapter</p>}>
        <HostedBookCheckpoint {...props} page={chapter} />
        {waiting && <WaitForChapter />}
      </Suspense>
    );
  }
  await act(async () => root!.render(tree(page)));
  const save = button(m.book_reader_checkpoint_save());
  await act(async () => {
    startTransition(() => root!.render(tree(replacement, true)));
  });
  expect(attempted).toHaveBeenCalled();
  expect(host.textContent).not.toContain('Opening another chapter');

  await click(save);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0]?.[0].data.command).toMatchObject({
    kind: 'save',
    address: { occurrenceId: page.address.selection.occurrenceId },
  });
  await act(async () => root!.render(tree(page)));
  expect(host.textContent).toContain(m.book_reader_checkpoint_saved());
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  Reflect.deleteProperty(window, 'Capacitor');
  document.body.replaceChildren();
});
afterAll(async () => {
  mock.module('@tanstack/react-start', () => actualStart);
  mock.module('@tanstack/react-start/server', () => actualServer);
  mock.restore();
  restoreDomGlobals();
  await window.happyDOM.close();
});

test('lost save replays its original sender, envelope, exact body, CAS and position without a new read or capture', async () => {
  const read = mock(async (_request: Parameters<CheckpointTransport['read']>[0]) => observation());
  let calls = 0;
  const write = mock(async (request: CheckpointDispatch): Promise<CheckpointWrite> => {
    if (calls++ === 0) throw new TypeError('lost response');
    if (calls === 2) return { state: 'conflict' };
    if (calls === 3) return { state: 'denied', access: 'closed' };
    return acknowledgement(request);
  });
  const transport: CheckpointTransport = { read, write };
  await mount(transport);
  expect(props.position.restore).toHaveBeenCalledWith(saved, expect.any(window.HTMLElement));
  await click(button(m.book_reader_checkpoint_save()));
  expect(host.textContent).toContain(m.book_reader_checkpoint_uncertain());
  expect(host.textContent).toContain(m.book_reader_checkpoint_intent_save({ chapter: page.title }));
  expect(host.textContent).toContain(
    m.book_reader_checkpoint_observed_saved({
      chapter: saved.resume.availability === 'available' ? saved.resume.title : '',
    }),
  );
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  const { clear, panel } = await clearControl();
  expect(clear.disabled).toBe(true);
  await closeResourceDetails(panel);
  expect(props.position.restore).toHaveBeenCalledWith(saved, host.querySelector('section'));
  const first = write.mock.calls[0]![0];
  expect(first.data).toEqual({
    viewer: id(8),
    locale: 'en',
    key: expect.any(String),
    command: {
      kind: 'save',
      subjectId: id(7),
      expectedRevision: '7',
      address: { ...saved.address, documentPosition: { blockId: 'visible', offset: 0 } },
    },
  });
  expect(first.headers).toEqual({ 'X-CSRF-Token': 'original-csrf' });
  expect(first.signal).toBe(read.mock.calls[0]![0].signal);
  props.position.capture = mock(() => ({ blockId: 'scrolled-after-save', offset: 0 }));
  const replacementSender = mock(async () => ({ state: 'uncertain' as const }));
  transport.write = replacementSender;
  await click(button(m.book_reader_checkpoint_retry_save()));
  expect(write.mock.calls[1]![0]).toBe(first);
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  await click(button(m.book_reader_checkpoint_retry_save()));
  expect(write.mock.calls[2]![0]).toBe(first);
  expect(host.textContent).toContain(m.platform_closed_message());
  expect(host.querySelector('a')).toBeNull();
  await click(button(m.book_reader_checkpoint_retry_save()));
  expect(write.mock.calls[3]![0]).toBe(first);
  expect(replacementSender).not.toHaveBeenCalled();
  expect(props.position.capture).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain(m.book_reader_checkpoint_saved());
  const link = host.querySelector('a')!;
  const href = new URL(link.href);
  expect(href.pathname).toBe(`/en/books/${id(1)}/read`);
  expect([...href.searchParams.keys()].sort()).toEqual([
    'bodyPost',
    'bodyRevision',
    'bodySha256',
    'occurrence',
    'release',
    'subject',
    'view',
  ]);
  expect(href.hash).toBe('');
});

const devicePosition = { blockId: 'device-block', offset: 0, revision: id(12) };

function installPositionBridge(readExactPosition: (input: { href: string; viewer: string }) => Promise<unknown>) {
  const removeExactPosition = mock(async (_input: { href: string; viewer: string; revision: string }) => ({
    removed: true,
  }));
  Object.defineProperty(window, 'Capacitor', {
    configurable: true,
    value: {
      isNativePlatform: () => true,
      Plugins: {
        RezicsOfflineBook: {
          readExactChapter: async () => ({ state: 'online' }),
          readExactPosition,
          removeExactPosition,
        },
      },
    },
  });
  return removeExactPosition;
}

test('choosing exact device and server blocks only reveals them, then explicit device save replays one revision-bound intent', async () => {
  const readDevice = mock(async (_input: { href: string; viewer: string }) => ({ position: devicePosition }));
  const discard = installPositionBridge(readDevice);
  let advances = 0;
  const writes = mock(async (request: CheckpointDispatch): Promise<CheckpointWrite> => {
    if (advances === 0) {
      advances++;
      return { state: 'uncertain' };
    }
    return acknowledgement(request);
  });
  await mount({ read: async () => observation(), write: writes });
  expect(readDevice).toHaveBeenCalledWith({
    href: `/en/books/${id(1)}/read?view=chapter&release=${id(3)}&occurrence=${id(4)}&bodyPost=${id(5)}&bodyRevision=${id(6)}&bodySha256=${'a'.repeat(64)}`,
    viewer: id(8),
  });
  expect(props.position.restore).not.toHaveBeenCalled();
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  const [device, server] = host.querySelectorAll<HTMLInputElement>('input[type="radio"]');
  await click(server!);
  expect(props.position.reveal).toHaveBeenLastCalledWith(
    saved.address.documentPosition,
    expect.any(window.HTMLElement),
  );
  await click(device!);
  expect(props.position.reveal).toHaveBeenLastCalledWith(devicePosition, expect.any(window.HTMLElement));
  expect(writes).not.toHaveBeenCalled();
  expect(discard).not.toHaveBeenCalled();

  await click(button(m.book_reader_checkpoint_save()));
  const request = writes.mock.calls[0]![0];
  expect(request.data.command).toEqual({
    kind: 'save',
    subjectId: id(7),
    expectedRevision: '7',
    address: { ...saved.address, documentPosition: { blockId: 'device-block', offset: 0 } },
  });
  await click(button(m.book_reader_checkpoint_retry_save()));
  expect(writes.mock.calls[1]![0]).toBe(request);
  expect(advances).toBe(1);
  expect(host.querySelector('fieldset')).toBeNull();
});

test('keeping the server position removes only the reviewed local revision and sends no server write', async () => {
  const discard = installPositionBridge(async () => ({ position: devicePosition }));
  const write = mock(async (request: CheckpointDispatch) => acknowledgement(request));
  await mount({ read: async () => observation(), write });
  const server = host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!;
  await click(server);
  expect(discard).not.toHaveBeenCalled();
  await click(button(m.catalogue_terms_keep_current()));
  expect(discard).toHaveBeenCalledWith({
    href: expect.stringContaining(`&bodyRevision=${id(6)}&bodySha256=`),
    viewer: id(8),
    revision: devicePosition.revision,
  });
  expect(write).not.toHaveBeenCalled();
  expect(host.querySelector('fieldset')).toBeNull();
});

test('an invalid device observation leaves the admitted server restore and resume available', async () => {
  installPositionBridge(async () => ({ position: { ...devicePosition, revision: 'malformed' } }));
  const write = mock(async (request: CheckpointDispatch) => acknowledgement(request));
  await mount({ read: async () => observation(), write });
  expect(props.position.restore).toHaveBeenCalledWith(saved, host.querySelector('section'));
  expect(host.querySelector('[data-slot="checkpoint-resume"]')?.getAttribute('aria-description')).toBe(
    'Previously saved chapter',
  );
  expect(host.querySelector('fieldset')).toBeNull();
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  expect(write).not.toHaveBeenCalled();
});

test('an applied clear without current readback offers only read recovery', async () => {
  const write = mock(async (): Promise<CheckpointWrite> => ({ state: 'applied' }));
  await mount({ read: async () => observation(), write });
  await clearCheckpoint();
  expect(host.textContent).toContain(m.book_reader_checkpoint_applied());
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_retry_clear());
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_cleared());
  expect(host.querySelector('a')).toBeNull();
  await click(button(m.book_reader_checkpoint_recover_current()));
  expect(props.reload).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledTimes(1);
});

test('unknown clear retains its supplied saved chapter, replays CAS and confirms only native none', async () => {
  let attempts = 0;
  const write = mock(async (request: CheckpointDispatch): Promise<CheckpointWrite> =>
    attempts++ === 0 ? { state: 'uncertain' } : acknowledgement(request),
  );
  await mount({ read: async () => observation(), write });
  await clearCheckpoint();
  expect(host.textContent).toContain(m.book_reader_checkpoint_intent_clear({ chapter: 'Previously saved chapter' }));
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  expect(write.mock.calls[0]![0].data.command).toEqual({ kind: 'clear', subjectId: id(7), expectedRevision: '7' });
  await click(button(m.book_reader_checkpoint_retry_clear()));
  expect(write.mock.calls[1]![0]).toBe(write.mock.calls[0]![0]);
  expect(host.textContent).toContain(m.book_reader_checkpoint_cleared());
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_observed_none());
  expect(host.textContent).not.toContain('Previously saved chapter');
  expect(host.querySelector('a')).toBeNull();
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(false);
  expect(document.activeElement).toBe(host.querySelector('[role="status"]'));
  await click(button(m.book_reader_checkpoint_save()));
  expect(write.mock.calls[2]![0].data.command).toMatchObject({ kind: 'save', expectedRevision: '8' });
});

for (const variation of [
  'conflict',
  'different-digest',
  'different-language',
  'different-position',
  'clear-still-saved',
] as const) {
  test(`${variation} requires explicit current-reading recovery and never claims the original action succeeded`, async () => {
    await mount({
      read: async () => observation(),
      write: async (request) =>
        variation === 'conflict'
          ? { state: 'conflict' }
          : {
              state: 'ready',
              value: {
                ...saved,
                resume: { availability: 'available', title: 'Independent current chapter', targetPostId: id(5) },
                address:
                  request.data.command.kind === 'save'
                    ? {
                        ...request.data.command.address,
                        ...(variation === 'different-digest'
                          ? { targetSha256: 'b'.repeat(64) }
                          : variation === 'different-language'
                            ? { bodyLanguage: 'ja' }
                            : { documentPosition: null }),
                      }
                    : saved.address,
              },
            },
    });
    if (variation === 'clear-still-saved') await clearCheckpoint();
    else await click(button(m.book_reader_checkpoint_save()));
    expect(host.textContent).toContain(m.book_reader_changed());
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_saved());
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_cleared());
    expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
    if (variation !== 'conflict')
      expect(host.textContent).toContain(
        m.book_reader_checkpoint_observed_saved({ chapter: 'Independent current chapter' }),
      );
    await click(button(m.book_reader_checkpoint_recover_current()));
    expect(props.reload).toHaveBeenCalledTimes(1);
  });
}

test('saving and resuming a language retains its full exact body while another language cannot restore its position', async () => {
  const selected: BookChapterPage = {
    ...page,
    address: { ...page.address, selection: { ...page.address.selection, bodyLanguage: 'zh-Hant' } },
  };
  const checkpoint = { ...saved, address: { ...saved.address, bodyLanguage: 'zh-Hant' } };
  const write = mock(async (request: CheckpointDispatch) => acknowledgement(request));
  await mount({ read: async () => observation(checkpoint), write });
  await render({ page: selected });
  const href = new URL(host.querySelector('a')!.href);
  expect(href.searchParams.get('bodyLanguage')).toBe('zh-Hant');
  expect(href.searchParams.get('bodyPost')).toBe(id(5));
  expect(href.searchParams.get('bodyRevision')).toBe(id(6));
  expect(href.searchParams.get('bodySha256')).toBe('a'.repeat(64));
  await click(button(m.book_reader_checkpoint_save()));
  const command = write.mock.calls[0]![0].data.command;
  if (command.kind !== 'save') throw new Error('Expected save');
  expect(command.address.bodyLanguage).toBe('zh-Hant');
  const { matchesCheckpointChapter } = await import('../src/books/reader/checkpoint-position');
  expect(matchesCheckpointChapter(saved.address, selected)).toBe(true);
  expect(matchesCheckpointChapter(checkpoint.address, selected)).toBe(true);
  expect(matchesCheckpointChapter({ ...checkpoint.address, bodyLanguage: 'ja' }, selected)).toBe(false);
  expect(matchesCheckpointChapter({ ...checkpoint.address, targetPostId: id(9) }, selected)).toBe(false);
  const otherBody: BookChapterPage = {
    ...selected,
    address: {
      ...selected.address,
      selection: {
        ...selected.address.selection,
        body: { ...selected.address.selection.body, sha256: 'b'.repeat(64) },
      },
    },
  };
  // An omitted language may match an explicit selection only if the complete body tuple still agrees.
  expect(matchesCheckpointChapter(saved.address, otherBody)).toBe(false);
});

test('failed checkpoint read retries only its original reading operands, preserves a Library edit and focuses its result', async () => {
  let reads = 0;
  const read = mock(async (_request: Parameters<CheckpointTransport['read']>[0]) =>
    reads++ === 0 ? { state: 'unavailable' as const } : observation(none),
  );
  const write = mock(async () => ({ state: 'uncertain' as const }));
  await mount({ read, write });
  const edit = document.createElement('input');
  edit.value = 'independent Library progress draft';
  host.prepend(edit);
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_none());
  expect(host.textContent).toContain(m.book_reader_checkpoint_unavailable());
  expect(host.querySelector('a')).toBeNull();
  await click(button(m.book_reader_checkpoint_retry_read()));
  expect(read.mock.calls[1]![0]).toEqual(read.mock.calls[0]![0]);
  expect(props.position.restore).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
  expect(edit.value).toBe('independent Library progress draft');
  expect(document.activeElement).toBe(host.querySelector('[role="status"]'));
  expect(host.textContent).toContain(m.book_reader_checkpoint_none());
});

for (const moved of [false, true]) {
  test(`touch Retry restores the matching block only if the reader has not moved: moved=${moved}`, async () => {
    const read = mock(async () => observation());
    const write = mock(async () => ({ state: 'uncertain' as const }));
    await mount({ read, write });

    const workspace = document.createElement('section');
    workspace.dataset.slot = 'hosted-book-reader';
    const frame = document.createElement('div');
    frame.dataset.slot = 'reading-position';
    frame.dataset.pinned = 'false';
    frame.append(host);
    const article = document.createElement('article');
    const block = document.createElement('p');
    block.dataset.blockId = 'before';
    block.getBoundingClientRect = () => new window.DOMRect(0, 500, 300, 24) as DOMRect;
    article.append(block);
    workspace.append(frame, article);
    document.body.append(workspace);
    const position = createCheckpointPosition(page, { current: article }, () => true);
    const stop = position.connect();
    const scroll = spyOn(window, 'scrollBy').mockImplementation(() => {});
    const nextFrame = () =>
      act(async () => {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      });
    try {
      let attempts = 0;
      const retrying = mock(async (): Promise<CheckpointObservation> =>
        attempts++ === 0 ? { state: 'unavailable' } : observation(),
      );
      await render({ transport: { read: retrying, write }, position });
      await nextFrame();
      expect(retrying).toHaveBeenCalledTimes(1);
      const retry = button(m.book_reader_checkpoint_retry_read());
      if (moved) article.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true }));
      await act(async () => {
        retry.dispatchEvent(new window.Event('touchstart', { bubbles: true }));
        retry.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));
        retry.dispatchEvent(new window.MouseEvent('click', { detail: 1, bubbles: true }));
      });
      await nextFrame();
      expect(retrying).toHaveBeenCalledTimes(2);
      expect(write).not.toHaveBeenCalled();
      expect(scroll.mock.calls).toEqual(moved ? [] : [[{ top: 484, behavior: 'instant' }]]);
    } finally {
      stop();
      scroll.mockRestore();
    }
  });
}

for (const replacement of ['viewer', 'locale', 'page', 'subject', 'credential', 'position'] as const) {
  test(`${replacement} replacement discards the uncertain visit and fences its late acknowledgement`, async () => {
    const late = deferred<CheckpointWrite>();
    let sent!: CheckpointDispatch;
    const read = mock(async () => observation(none));
    await mount({
      read,
      write: async (request) => {
        sent = request;
        return late.promise;
      },
    });
    await click(button(m.book_reader_checkpoint_save()));
    const patch: Partial<HostedBookCheckpointProps> =
      replacement === 'viewer'
        ? { viewer: id(9) }
        : replacement === 'locale'
          ? { locale: 'fr' }
          : replacement === 'subject'
            ? { subjectId: id(10) }
            : replacement === 'credential'
              ? { isCurrent: () => true }
              : replacement === 'position'
                ? {
                    position: {
                      capture: () => null,
                      restore: mock(() => {}),
                      hasAnchor: () => false,
                      reveal: () => false,
                    },
                  }
                : { page: { ...page } };
    await render(patch);
    expect(sent.signal.aborted).toBe(true);
    await act(async () => late.resolve(acknowledgement(sent)));
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_saved());
    expect(host.textContent).not.toContain(m.book_reader_checkpoint_intent_save({ chapter: page.title }));
    expect(host.querySelector('a')).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });
}

test('equal-value A/B/A visits fence late reads and never restore a retired private checkpoint', async () => {
  const late = deferred<CheckpointObservation>();
  let calls = 0;
  const read = mock(async () => (calls++ === 0 ? late.promise : observation(none)));
  await mount({ read, write: async () => ({ state: 'uncertain' }) });
  const original = props.page;
  await render({ page: { ...page } });
  await render({ page: original });
  await act(async () => late.resolve(observation()));
  expect(host.textContent).toContain(m.book_reader_checkpoint_none());
  expect(host.querySelector('[data-slot="checkpoint-resume"]')).toBeNull();
  expect(props.position.restore).toHaveBeenCalledTimes(2);
});

test('a fresh matching observation after replacement never confirms the uncertain original save', async () => {
  let sent!: CheckpointDispatch;
  let reads = 0;
  await mount({
    read: async () =>
      observation(
        reads++ === 0
          ? none
          : {
              ...saved,
              address: sent.data.command.kind === 'save' ? sent.data.command.address : saved.address,
            },
      ),
    write: async (request) => {
      sent = request;
      return { state: 'uncertain' };
    },
  });
  await click(button(m.book_reader_checkpoint_save()));
  expect(button(m.book_reader_checkpoint_save()).disabled).toBe(true);
  await render({ page: { ...page } });
  expect(host.querySelector('[data-slot="checkpoint-resume"]')?.getAttribute('aria-description')).toBe(
    'Previously saved chapter',
  );
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_saved());
  expect(
    [...host.querySelectorAll('button')].some((entry) => entry.textContent === m.book_reader_checkpoint_retry_save()),
  ).toBe(false);
});

test('moving focus during an active request cancels result focus even when focus returns to the reading controls', async () => {
  const late = deferred<CheckpointWrite>();
  let sent!: CheckpointDispatch;
  await mount({
    read: async () => observation(),
    write: async (request) => {
      sent = request;
      return late.promise;
    },
  });
  await click(button(m.book_reader_checkpoint_save()));
  const elsewhere = document.createElement('button');
  document.body.append(elsewhere);
  elsewhere.focus();
  const menu = host.querySelector<HTMLElement>('[data-slot="checkpoint-panel"] > summary')!;
  menu.focus();
  await act(async () => late.resolve(acknowledgement(sent)));
  expect(document.activeElement).toBe(menu);
});

test('retirement removes private controls and prevents late effects and keyboard focus theft', async () => {
  const late = deferred<CheckpointWrite>();
  let current = true;
  await mount({ read: async () => observation(), write: async () => late.promise });
  await render({ isCurrent: () => current });
  await clearCheckpoint();
  const elsewhere = document.createElement('button');
  document.body.append(elsewhere);
  elsewhere.focus();
  current = false;
  await render();
  expect(host.textContent).toBe('');
  await act(async () => late.resolve({ state: 'ready', value: none }));
  expect(document.activeElement).toBe(elsewhere);
  expect(props.reload).not.toHaveBeenCalled();
});

test('withheld saved destination retains Clear without a resume link, and denial removes supplied private context', async () => {
  const write = mock(async (_request: CheckpointDispatch): Promise<CheckpointWrite> => ({ state: 'denied' }));
  await mount({ read: async () => observation({ ...saved, resume: { availability: 'unavailable' } }), write });
  expect(host.textContent).toContain(m.book_reader_checkpoint_withheld());
  expect(host.querySelector('a')).toBeNull();
  await clearCheckpoint();
  expect(write.mock.calls[0]![0].data.command).toEqual({ kind: 'clear', subjectId: id(7), expectedRevision: '7' });
  expect(host.textContent).not.toContain(m.book_reader_checkpoint_none());
  expect(host.querySelector('[data-slot="resource-details"]')).toBeNull();
});

test('a withdrawn checkpoint offers the admitted public contents without disclosing the saved chapter', async () => {
  const publicContentsHref = `/en/books/${id(1)}/read?subject=${id(7)}&view=contents`;
  const write = mock(async (): Promise<CheckpointWrite> => ({ state: 'denied' }));
  await mount({
    read: async () => observation({ ...saved, resume: { availability: 'unavailable', publicContentsHref } }),
    write,
  });

  const navigate = mock((_href: string, _keyboard?: boolean) => {});
  await render({ navigate });
  const links = [...host.querySelectorAll('a')];
  expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    [m.book_reader_root(), publicContentsHref],
  ]);
  await click(links[0]!);
  expect(navigate).toHaveBeenCalledWith(publicContentsHref, true);
  expect(host.textContent).toContain(m.book_reader_checkpoint_withheld());
  expect(host.textContent).not.toContain('Previously saved chapter');
  expect((await clearControl()).clear.disabled).toBe(false);
  expect(write).not.toHaveBeenCalled();
});

test('Strict Mode replacement setup owns a fresh signal and rejects the retired setup response', async () => {
  const late = deferred<CheckpointObservation>();
  const requests: Parameters<CheckpointTransport['read']>[0][] = [];
  await mount(
    {
      read: async (request) => {
        requests.push(request);
        return requests.length === 1 ? late.promise : observation(none);
      },
      write: async () => ({ state: 'uncertain' }),
    },
    true,
  );
  expect(requests).toHaveLength(2);
  expect(requests[0]!.signal.aborted).toBe(true);
  expect(requests[1]!.signal.aborted).toBe(false);
  await act(async () => late.resolve(observation()));
  expect(host.querySelector('a')).toBeNull();
});
