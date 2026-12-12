import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import * as start from '../.storybook/react-start';
import type { PersonalLibraryCurrentRead, PersonalContinueRead } from '../src/library/personal-library-server';
import type { LibraryMutationResult, PersonalLibraryEntry } from '../src/library/entries-read';
import {
  captureReceivedEntryVisit,
  receivedEntryObservation,
  receivedEntryVisitIsCurrent,
  type ReceivedEntryReadSource,
} from '../src/library/received-entry-reading/current';
import type { ShelfOrigin } from '../src/library/personal-shelf-origin';
import type { ShelfSearch } from '../src/library/shelf-params';
import type { ShelfRow } from '../src/library/shelf-rows';

// Mocked DOM coverage for controller integration with the installed Library application boundary.
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Element: window.Element,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const descriptors = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const viewer = (subject: string, csrfToken: string | null = `csrf-${subject}`) => ({
  state: 'signed-in',
  subject,
  csrfToken,
});
const groups = [
  'personal_library',
  'reading_progress',
  'library_entry.delete',
  'library_entry.restore',
  'library_label.list',
  'library_label.assign',
];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function response(subject: string): PersonalLibraryCurrentRead {
  const entry = (n: number): PersonalLibraryEntry => ({
    subjectId: id(n),
    state: n === 3 ? 'completed' : 'planned',
    revision: 7,
    incarnationId: id(90 + n),
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    changeKey: id(100 + n),
    removeKey: id(200 + n),
    stateOptions: ['planned', 'completed'].map((id) => ({ id, label: { text: id, lang: 'en' } })),
    subject: { id: id(n), type: 'Book', types: ['Book'], label: `Private ${subject} ${n}`, cover: null },
  });
  return {
    sessionSubject: subject,
    requested: { type: null, state: null, cursor: null, orderBy: 'lastActivity', direction: 'desc', locale: 'en' },
    page: { signedIn: true, entries: [entry(1), entry(2), entry(3)], next: null },
    continueEntries: { state: 'unavailable' },
    navigation: { pins: { state: 'closed' }, collections: [], collectionsState: 'loaded' },
  };
}
const saved = (n: number): LibraryMutationResult => ({
  ok: true,
  entry: { subjectId: id(n), state: 'completed', revision: 8, incarnationId: id(90 + n), updatedAt: '2026-02-01' },
});
const entryStamp = ({ subjectId, revision, incarnationId }: PersonalLibraryEntry) => ({
  subjectId,
  revision,
  ...(incarnationId === undefined ? {} : { incarnationId }),
});
function handler(node: Element, name: string): (event?: unknown) => void {
  const key = Object.keys(node).find((value) => value.startsWith('__reactProps$'))!;
  return (node as unknown as Record<string, Record<string, (event?: unknown) => void>>)[key]![name]!;
}
function readingSource(
  entry: PersonalLibraryEntry,
  isCurrent: () => boolean = () => true,
  origin: ShelfOrigin | null = null,
): ReceivedEntryReadSource {
  const row: ShelfRow = { entry, conflict: false, failure: null };
  return {
    originKey: {},
    population: [entry],
    rows: [row],
    locale: 'en',
    isCurrent,
    progressAdmitted: () => true,
    origin,
  };
}
async function mount(initial?: PersonalLibraryCurrentRead) {
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createRootRoute, createMemoryHistory, createRouter, RouterContextProvider } =
    await import('@tanstack/react-router');
  const { LibraryApplicationBoundary } = await import('../src/session/library-application');
  const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { PersonalLibraryCurrent } = await import('../src/library/personal-library-current');
  const server = await import('../src/library/personal-library-server');
  const actions = await import('../src/library/entries-actions');
  const labelActions = await import('../src/library/subject-slot-actions');
  const labelReader = await import('../src/library/labels-actions');
  const page = await import('../src/library/entries-page');
  const rows = await import('../src/library/shelf-rows');
  const labels = await import('../src/library/subject-labels.tsx');
  const toast = await import('@rezics/ui/undo-toast');
  const { m } = await import('../src/paraglide/messages.js');
  let controls!: ReturnType<typeof rows.useShelfRows>;
  let continueRead!: NonNullable<Parameters<typeof page.PersonalLibraryPage>[0]['continueRead']>;
  let more!: Parameters<typeof labels.SubjectLabelMore>[0];
  const useRows = rows.useShelfRows;
  const renderPage = page.PersonalLibraryPage;
  const renderMore = labels.SubjectLabelMore;
  const spies = [
    spyOn(rows, 'useShelfRows').mockImplementation((...args) => (controls = useRows(...args))),
    spyOn(page, 'PersonalLibraryPage').mockImplementation((props) => {
      continueRead = props.continueRead!;
      return createElement(renderPage, props);
    }),
    spyOn(labels, 'SubjectLabelMore').mockImplementation((props) => {
      more = props;
      return createElement(renderMore, props);
    }),
    spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}, { status: 503 })),
  ];
  const reads: ReturnType<typeof deferred<PersonalLibraryCurrentRead>>[] = [];
  const continues: ReturnType<typeof deferred<PersonalContinueRead>>[] = [];
  const writes: {
    input: Parameters<typeof actions.savePersonalLibraryEntry>[0];
    work: ReturnType<typeof deferred<LibraryMutationResult>>;
  }[] = [];
  const searches: {
    input: Parameters<typeof labelReader.readSubjectLabelPage>[0];
    work: ReturnType<typeof deferred<Awaited<ReturnType<typeof labelReader.readSubjectLabelPage>>>>;
  }[] = [];
  const undos: (() => void)[] = [];
  spies.push(
    spyOn(server, 'readPersonalLibraryCurrent').mockImplementation(() => {
      const work = deferred<PersonalLibraryCurrentRead>();
      reads.push(work);
      return work.promise;
    }),
    spyOn(server, 'readPersonalLibraryContinue').mockImplementation(() => {
      const work = deferred<PersonalContinueRead>();
      continues.push(work);
      return work.promise;
    }),
    spyOn(actions, 'savePersonalLibraryEntry').mockImplementation((input) => {
      const work = deferred<LibraryMutationResult>();
      writes.push({ input, work });
      return work.promise;
    }),
    spyOn(labelReader, 'readSubjectLabelPage').mockImplementation((input) => {
      const work = deferred<Awaited<ReturnType<typeof labelReader.readSubjectLabelPage>>>();
      searches.push({ input, work });
      return work.promise;
    }),
    spyOn(toast, 'undoToast').mockImplementation((_message, undo) => {
      undos.push(undo);
      return 'undo';
    }),
  );
  const remove = spyOn(actions, 'deletePersonalLibraryEntry').mockResolvedValue({
    ok: true,
    undo: { deletionId: id(80), revision: 8 },
  });
  const restore = spyOn(actions, 'restorePersonalLibraryEntryAction').mockResolvedValue({
    ok: false,
    reason: 'expired',
  });
  const assign = spyOn(labelActions, 'mutateSubjectLabelAction').mockResolvedValue({
    ok: false,
    reason: 'unavailable',
  });
  const readLabelReview = spyOn(server, 'readShelfLabelReviewPage').mockImplementation(async ({ data }) => ({
    sessionSubject: data.viewer,
    requested: server.personalLibraryAddress(data.search, 'en'),
    entries: controls.rows.map(({ entry }) => entryStamp(entry)),
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], viewer('A'));
  client.setQueryData(['exposure', 'anonymous'], []);
  const exposure = viewerExposureLifetime(client);
  const releaseExposure = exposure.subscribe(() => {});
  let currentAdmission = groups;
  const admission = (admitted = groups) => {
    currentAdmission = admitted;
    const current = exposure.getSnapshot();
    if (current.state !== 'signed-in') return;
    const { observation } = current;
    client.setQueryData(viewerExposureQuery(observation).queryKey, {
      state: 'ready',
      subject: observation.subject,
      admitted,
    });
  };
  admission();
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/en/library'] }),
  });
  await router.load();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const run = async (action: () => unknown) => {
    await act(async () => {
      action();
      await new Promise((done) => setTimeout(done, 0));
    });
  };
  const render = (initial = response('A'), search: ShelfSearch = {}) =>
    run(() =>
      root.render(
        <QueryClientProvider client={client}>
          <LibraryApplicationBoundary>
            <RouterContextProvider router={router}>
              <PersonalLibraryCurrent
                initial={initial}
                search={search}
                locale="en"
                display={{ layout: 'list', size: 'm' }}
              />
            </RouterContextProvider>
          </LibraryApplicationBoundary>
        </QueryClientProvider>,
      ),
    );
  const button = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === text)!;
  const dialogButton = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (node) => node.textContent === text,
    )!;
  const settle = async <T,>(work: ReturnType<typeof deferred<T>>, value: T) => run(() => work.resolve(value));
  await render(initial);
  return {
    host,
    client,
    router,
    m,
    reads,
    continues,
    writes,
    searches,
    undos,
    remove,
    restore,
    assign,
    readLabelReview,
    render,
    run,
    settle,
    button,
    dialogButton,
    get controls() {
      return controls;
    },
    get more() {
      return more;
    },
    get continueRead() {
      return continueRead;
    },
    session: (subject: string, token?: string | null) => {
      client.setQueryData(['session'], viewer(subject, token));
      admission(currentAdmission);
    },
    admission,
    refresh: () =>
      run(() => {
        void client.refetchQueries({ queryKey: ['personal-library-current'], type: 'active' });
      }),
    debounce: () =>
      run(() => {}).then(() =>
        act(async () => {
          await new Promise((done) => setTimeout(done, 275));
        }),
      ),
    close: async () => {
      await act(async () => root.unmount());
      releaseExposure();
      client.clear();
      host.remove();
      [...spies, remove, restore, assign, readLabelReview].forEach((spy) => spy.mockRestore());
    },
  };
}

test('A viewer or address change retires shelf reads, entry changes and Undo before commit', async () => {
  const ui = await mount();
  try {
    await ui.run(() => ui.controls.selectPage());
    const old = ui.controls;
    await ui.run(() => {
      void old.changeState(id(1), 'completed');
    });
    expect(ui.writes).toHaveLength(1);
    let staleContinue!: ReturnType<typeof ui.continueRead>;
    await ui.run(() => {
      staleContinue = ui.continueRead();
    });
    await ui.run(() => {
      ui.session('B');
      expect(old.isCurrent()).toBe(false); // Cache is replaced, React has not rendered.
      ui.session('A');
      expect(old.isCurrent()).toBe(false);
      old.selectPage();
      void old.changeState(id(2), 'completed');
      old.askRemove(id(2));
    });
    expect(ui.writes).toHaveLength(1);
    await ui.settle(ui.reads.at(-1)!, response('A'));
    await ui.run(() => {
      void ui.controls.changeState(id(2), 'completed');
    });
    expect(ui.controls.pending).toBe(true);
    await ui.settle(ui.reads[0]!, response('A')); // First A request cannot revive its retired seed.
    await ui.settle(ui.writes[0]!.work, saved(1));
    expect(ui.writes).toHaveLength(2);
    expect(ui.controls.pending).toBe(true);
    await ui.settle(ui.continues[0]!, {
      sessionSubject: 'A',
      requested: response('A').requested,
      result: { state: 'loaded', entries: [], next: null },
    });
    expect(await staleContinue).toEqual({ state: 'unavailable' });
    await ui.settle(ui.writes[1]!.work, saved(2));
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => {
      void ui.controls.remove();
    });
    await ui.run(() => {
      void ui.controls.changeState(id(3), 'planned');
      ui.undos[0]!();
    });
    expect(ui.restore).not.toHaveBeenCalled(); // Queued behind the current command.
    const current = ui.controls;
    await ui.run(() => {
      ui.session('B');
      ui.undos[0]!();
    });
    await ui.settle(ui.reads.at(-1)!, response('B'));
    await ui.run(() => {
      void ui.controls.changeState(id(1), 'completed');
    });
    await ui.settle(ui.writes[2]!.work, saved(3));
    expect(ui.restore).not.toHaveBeenCalled();
    expect(ui.controls.pending).toBe(true);
    expect(ui.host.textContent).toContain('Private B');
    expect(ui.host.textContent).not.toContain('Private A');
    await ui.settle(ui.writes[3]!.work, saved(1));
    const readKey = ui.client
      .getQueryCache()
      .findAll({ queryKey: ['personal-library-current'], type: 'active' })[0]!.queryKey;
    const cached = ui.client.getQueryData<{ value: PersonalLibraryCurrentRead }>(readKey)!;
    const retiredRead = ui.controls;
    await ui.run(() => {
      ui.client.setQueryData(readKey, { ...cached, value: response('A') });
      expect(retiredRead.isCurrent()).toBe(false);
      ui.client.setQueryData(readKey, cached);
      expect(retiredRead.isCurrent()).toBe(false);
    });
    await ui.refresh();
    const staleRefresh = ui.reads.at(-1)!;
    await ui.run(() => {
      ui.router.emit({
        type: 'onBeforeNavigate',
        fromLocation: ui.router.state.location,
        toLocation: { ...ui.router.state.location, publicHref: '/en/library?cursor=other&direction=asc' },
        pathChanged: false,
        hrefChanged: true,
      });
      expect(ui.controls.isCurrent()).toBe(false);
      ui.router.emit({
        type: 'onBeforeNavigate',
        fromLocation: ui.router.state.location,
        toLocation: ui.router.state.location,
        pathChanged: false,
        hrefChanged: true,
      });
      expect(current.isCurrent()).toBe(false);
    });
    await ui.settle(staleRefresh, response('B'));
    expect(ui.host.textContent).not.toContain('Private B');
    await ui.settle(ui.reads.at(-1)!, { ...response('B'), sessionSubject: 'A' });
    expect(ui.host.textContent).not.toContain('Private A');
    expect(ui.host.textContent).not.toContain('Private B');
  } finally {
    await ui.close();
  }
});

test('Received Entry reading retires on row replacement or a changed reader origin while ignoring write keys', () => {
  const page = response('A').page;
  if (!page.signedIn) throw new Error('Expected the signed-in personal shelf page.');
  const entry = page.entries[0]!;
  const source = readingSource(entry);
  const row = source.rows[0]!;
  const visit = captureReceivedEntryVisit(source, row)!;

  const commandKeyRotation = { ...entry, changeKey: id(700), removeKey: id(701) };
  expect(receivedEntryObservation(commandKeyRotation)).toBe(receivedEntryObservation(entry));
  source.population = [commandKeyRotation];
  source.rows = [{ ...row, entry: commandKeyRotation }];
  expect(receivedEntryVisitIsCurrent(visit, source)).toBe(true);

  const replacement = { ...commandKeyRotation, revision: 8, incarnationId: id(991) };
  source.population = [replacement];
  source.rows = [{ ...row, entry: replacement }];
  expect(receivedEntryVisitIsCurrent(visit, source)).toBe(false);
  const reselected = captureReceivedEntryVisit(source, source.rows[0]!);
  expect(reselected).not.toBeNull();

  let current = true;
  const authority: ShelfOrigin = {
    current: () => current,
    viewer: () => 'A',
    capture: () => () => current,
    version: () => '1',
    watch: () => () => {},
    headers: () => new Headers(),
  };
  const originSource = readingSource(replacement, () => true, authority);
  const originVisit = captureReceivedEntryVisit(originSource, originSource.rows[0]!);
  expect(originVisit).not.toBeNull();
  current = false;
  expect(receivedEntryVisitIsCurrent(originVisit!, originSource)).toBe(false);
});

test('A signed-in Shelf keeps authorized reads and label search available without a CSRF token, while writes stay unsent', async () => {
  const ui = await mount();
  try {
    await ui.run(() => ui.session('A', null));
    await ui.refresh();
    const page = response('A');
    await ui.settle(ui.reads.at(-1)!, page);
    expect(ui.host.textContent).toContain('Private A 1');

    let recovered!: ReturnType<typeof ui.continueRead>;
    await ui.run(() => {
      recovered = ui.continueRead();
    });
    await ui.settle(ui.continues.at(-1)!, {
      sessionSubject: 'A',
      requested: page.requested,
      result: {
        state: 'loaded',
        entries: [{ subjectId: id(4), label: 'Continue A', summary: null, progress: null }],
        next: null,
      },
    } as never);
    expect(await recovered).toMatchObject({ state: 'loaded', entries: [{ label: 'Continue A' }] });

    await ui.run(() => {
      ui.controls.select(id(1), true);
      void ui.controls.changeState(id(1), 'completed');
    });
    expect(ui.writes).toHaveLength(0);
    await ui.run(() => ui.button(ui.m.library_selected_labels_open()).click());
    await ui.debounce();
    await ui.settle(ui.searches.at(-1)!.work, {
      state: 'loaded',
      labels: [{ id: 'label-read', name: 'Read without mutation token', revision: 1 }],
      next: null,
      provenance: { viewer: 'A', csrfToken: null, query: '', cursor: undefined },
    } as never);
    expect(ui.host.textContent).toContain('Read without mutation token');
  } finally {
    await ui.close();
  }
});

test('Per-operation retirement keeps healthy reads, exact uncertain keys and partial outcomes across nonempty token rotation and healthy refresh', async () => {
  const ui = await mount();
  try {
    await ui.settle(ui.reads[0]!, response('A'));
    await ui.run(() => ui.controls.selectPage());
    await ui.run(() => {
      void ui.controls.changeState(id(1), 'completed');
    });
    await ui.settle(ui.writes[0]!.work, saved(1));
    expect(ui.controls.selected).toEqual([id(2), id(3)]);
    await ui.run(() => {
      void ui.controls.changeState(id(2), 'completed');
    });
    await ui.settle(ui.writes[1]!.work, { ok: false, reason: 'unavailable' });
    expect(ui.controls.rows[1]!.unknownIntent).toEqual(ui.writes[1]!.input.data);
    const exact = ui.writes[1]!.input.data;
    await ui.run(() => ui.session('A', 'rotated'));
    await ui.refresh();
    const fresh = response('A');
    fresh.continueEntries = {
      state: 'loaded',
      entries: [{ subjectId: id(5), label: 'Healthy Continue', summary: null, progress: null }],
      next: null,
    };
    if (fresh.page.signedIn) fresh.page.entries[1]!.revision = 99;
    await ui.settle(ui.reads.at(-1)!, fresh);
    expect(ui.controls.rows.find((row) => row.entry.subjectId === id(2))!.unknownIntent).toEqual(exact);
    await ui.run(() => {
      void ui.controls.retryState(id(2));
    });
    expect(ui.writes[2]!.input.data).toEqual(exact);
    expect(new Headers(ui.writes[2]!.input.headers).get('X-CSRF-Token')).toBe('csrf-A');
    const before = ui.reads.length;
    const label = ui.controls.captureLabel();
    await ui.run(() => {
      ui.admission(groups.filter((group) => group !== 'library_label.assign'));
      expect(label()).toBe(false);
      ui.admission();
    });
    expect(label()).toBe(false);
    expect(ui.reads).toHaveLength(before);
    expect(ui.host.textContent).toContain('Private A');
    expect(ui.host.textContent).toContain('Healthy Continue');
    expect(ui.controls.pending).toBe(true); // Label retirement does not release an independent state command.
    await ui.settle(ui.writes[2]!.work, saved(2));
    await ui.run(() => ui.controls.selectPage());
    await act(async () => {
      const reviewed = await ui.controls.reviewSelectedLabel();
      await ui.controls.assignSelectedLabel({ id: id(9), name: 'Native name', revision: 7 }, 'assign', reviewed);
    });
    const labelInput = ui.assign.mock.calls[0]![0].data;
    await ui.run(() => ui.session('A', 'rotated-again'));
    await ui.refresh();
    await ui.settle(ui.reads.at(-1)!, response('A'));
    ui.assign.mockResolvedValueOnce({ ok: true, assignment: { id: id(91), revision: 1 } });
    await ui.run(() => {
      void ui.controls.retryLabel(id(1));
    });
    expect(ui.assign.mock.calls.at(-1)![0].data).toEqual(labelInput);
    expect(ui.controls.rows[0]!.unknownLabelIntent).toBeUndefined();
    expect(ui.controls.labelOutcomes.map((outcome) => outcome.status)).toEqual([
      'assigned',
      'not-attempted',
      'not-attempted',
    ]);
    await ui.run(() => ui.controls.askRemove(id(2)));
    ui.remove.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    await ui.run(() => {
      void ui.controls.remove();
    });
    const removal = ui.remove.mock.calls.at(-1)![0].data;
    await ui.refresh();
    await ui.settle(ui.reads.at(-1)!, response('A'));
    await ui.run(() => ui.controls.askRemove(id(2)));
    await ui.run(() => {
      void ui.controls.remove();
    });
    expect(ui.remove.mock.calls.at(-1)![0].data).toEqual(removal);
    const old = ui.controls;
    await ui.run(() => {
      ui.admission([]);
      expect(old.isCurrent()).toBe(false);
      ui.admission();
    });
    expect(old.isCurrent()).toBe(false);
    await ui.settle(ui.reads.at(-1)!, response('A'));
    expect(ui.controls.selected).toEqual([]);
    expect(ui.controls.isCurrent()).toBe(true);
    const recoveredWrites = ui.writes.length;
    await ui.run(() => {
      void ui.controls.changeState(id(1), 'completed');
    });
    expect(ui.writes).toHaveLength(recoveredWrites + 1);
    await ui.settle(ui.writes.at(-1)!.work, saved(1));
  } finally {
    await ui.close();
  }
});

test('Shelf keeps a definite refusal visible and retains an uncertain DELETE across refusal and operation retirement', async () => {
  const ui = await mount();
  try {
    await ui.settle(ui.reads[0]!, response('A'));
    ui.remove.mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => void ui.controls.remove());
    const refused = ui.remove.mock.calls[0]![0];
    expect(ui.controls.rows[0]!.entry.subjectId).toBe(id(1));
    expect(ui.controls.rows[0]!.failure).toBe('denied');
    expect(ui.controls.rows[0]!.unknownRemove).toBeUndefined();
    expect(ui.host.textContent).toContain(ui.m.library_sort_denied());
    expect(ui.undos).toHaveLength(0);

    ui.remove.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => void ui.controls.remove());
    const original = ui.remove.mock.calls[1]![0];
    expect(original.data.idempotencyKey).not.toBe(refused.data.idempotencyKey);
    await ui.run(() => ui.session('A', 'rotated'));
    await ui.refresh();
    const newer = response('A');
    if (newer.page.signedIn) newer.page.entries[0]!.revision = 99;
    await ui.settle(ui.reads.at(-1)!, newer);

    ui.remove.mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => void ui.controls.remove());
    expect(ui.remove.mock.calls[2]![0].data).toEqual(original.data);
    expect(new Headers(ui.remove.mock.calls[2]![0].headers).get('X-CSRF-Token')).toBe('csrf-A');
    expect(ui.controls.rows[0]!.unknownRemove).toMatchObject({ data: original.data });

    await ui.run(() => ui.admission(groups.filter((group) => group !== 'library_entry.delete')));
    await ui.run(() => ui.admission());
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => void ui.controls.remove());
    expect(ui.remove.mock.calls[3]![0].data).toEqual(original.data);
    expect(new Headers(ui.remove.mock.calls[3]![0].headers).get('X-CSRF-Token')).toBe('csrf-A');

    await ui.run(() => ui.session('B'));
    await ui.refresh();
    await ui.settle(ui.reads.at(-1)!, response('B'));
    expect(ui.controls.rows[0]!.entry.subject?.label).toBe('Private B 1');
    expect(ui.controls.rows[0]!.unknownRemove).toBeUndefined();
    ui.remove.mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => void ui.controls.remove());
    expect(ui.remove.mock.calls[4]![0].data.idempotencyKey).not.toBe(original.data.idempotencyKey);
    expect(new Headers(ui.remove.mock.calls[4]![0].headers).get('X-CSRF-Token')).toBe('csrf-B');
  } finally {
    await ui.close();
  }
});

test('Signed label first/debounced/next/retry pages require actual viewer and exact query/cursor, including empty pages; retained apply/more callbacks retire', async () => {
  const ui = await mount();
  try {
    await ui.settle(ui.reads[0]!, response('A'));
    await ui.run(() => ui.controls.selectPage());
    const open = () => ui.run(() => ui.button(ui.m.library_selected_labels_open()).click());
    const signed = (query = '', cursor?: string) => ({
      viewer: 'A',
      csrfToken: 'csrf-A',
      query,
      ...(cursor ? { cursor } : {}),
    });
    for (const provenance of [undefined, { ...signed(), viewer: 'B' }, signed('wrong'), signed('', 'wrong')]) {
      await open();
      await ui.debounce();
      await ui.settle(ui.searches.at(-1)!.work, {
        state: 'loaded',
        labels: provenance ? [{ id: id(9), name: 'Wrong private name', revision: 1 }] : [],
        next: null,
        ...(provenance ? { provenance } : {}),
      });
      expect(document.body.textContent).toContain(ui.m.library_subject_label_unavailable());
      expect(document.body.textContent).not.toContain('Wrong private name');
      await ui.run(() => ui.button(ui.m.library_collection_cancel()).click());
    }
    await open();
    await ui.debounce();
    const labels = [{ id: id(9), name: 'Native private name', revision: 7 }];
    await ui.settle(ui.searches.at(-1)!.work, { state: 'loaded', labels, next: 'signed-next', provenance: signed() });
    await ui.run(() =>
      document.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label="Native private name"]')!.click(),
    );
    await ui.run(() => ui.dialogButton(ui.m.library_selection_review()).click());
    const apply = handler(ui.dialogButton(ui.m.library_selected_labels_apply()), 'onClick');
    const more = ui.more;
    await ui.run(() => ui.button(ui.m.library_label_more()).click());
    await ui.settle(ui.searches.at(-1)!.work, { state: 'loaded', labels: [], provenance: signed('', 'wrong') });
    expect(document.body.textContent).not.toContain('Native private name');
    await ui.run(() => {
      apply();
      more.onPage({ state: 'loaded', labels });
    });
    expect(ui.assign).not.toHaveBeenCalled();
    await ui.run(() => ui.button(ui.m.library_collection_cancel()).click());
    await open();
    await ui.debounce();
    await ui.settle(ui.searches.at(-1)!.work, { state: 'loaded', labels, next: 'signed-next', provenance: signed() });
    await ui.run(() => ui.button(ui.m.library_label_more()).click());
    expect(ui.searches.at(-1)!.input.data).toEqual({ query: '', cursor: 'signed-next' });
    await ui.settle(ui.searches.at(-1)!.work, {
      state: 'unavailable',
      labels: [],
      reason: 'stale_cursor',
      provenance: signed('', 'signed-next'),
    });
    await ui.run(() => ui.button(ui.m.library_labels_filter()).click());
    expect(ui.searches.at(-1)!.input.data).toEqual({ query: '' });
    await ui.run(() => ui.session('A', 'rotated'));
    await ui.settle(ui.searches.at(-1)!.work, { state: 'loaded', labels, next: null, provenance: signed() });
    expect(document.body.textContent).toContain('Native private name');
    await ui.run(() => {
      apply();
      more.onPage({ state: 'loaded', labels });
    });
    expect(ui.assign).not.toHaveBeenCalled(); // Replacement page retired the old choice and callback.
    const searchFor = (value: string) =>
      ui.run(() => {
        const input = document.querySelector<HTMLInputElement>('input[autoComplete="off"]')!;
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }) as unknown as Event);
      });
    await searchFor('old');
    await ui.debounce();
    const oldResult = ui.searches.at(-1)!;
    expect(oldResult.input.data.query).toBe('old');
    await searchFor('new');
    await ui.settle(oldResult.work, {
      state: 'loaded',
      labels: [{ ...labels[0]!, name: 'Obsolete old query' }],
      provenance: signed('old'),
    });
    expect(document.body.textContent).not.toContain('Obsolete old query');
    await ui.debounce();
    await ui.settle(ui.searches.at(-1)!.work, { state: 'loaded', labels: [], next: null, provenance: signed('new') });
    expect(document.body.textContent).toContain(ui.m.library_selected_labels_no_matches());
    const count = ui.searches.length;
    await ui.run(() => {
      ui.admission(groups.filter((group) => group !== 'library_label.list'));
      apply();
      more.isCurrent!();
      ui.admission();
    });
    expect(more.isCurrent!()).toBe(false);
    expect(ui.assign).not.toHaveBeenCalled();
    expect(ui.host.textContent).toContain('Private A');
    expect(ui.reads).toHaveLength(1);
    expect(ui.searches).toHaveLength(count); // Debounce cannot dispatch from an obsolete scope.
  } finally {
    await ui.close();
  }
});

test('selected labels review exact entries across cursor pages, skip a replacement, and retry the original command', async () => {
  const first = response('A');
  const second = response('A');
  if (!first.page.signedIn || !second.page.signedIn) throw new Error('Expected signed-in shelf fixtures');
  const [firstEntry, secondEntry, unselected] = first.page.entries;
  if (!firstEntry?.incarnationId || !secondEntry?.incarnationId || !unselected)
    throw new Error('Expected two incarnated shelf targets and an unselected entry');
  const cursor = 'second-shelf-page';
  first.page = { ...first.page, entries: [firstEntry], next: cursor };
  second.requested = { ...second.requested, cursor };
  second.page = { ...second.page, entries: [secondEntry, unselected] };
  const ui = await mount(first);
  try {
    const select = (title: string) =>
      ui.run(() => ui.host.querySelector<HTMLButtonElement>(`[role="checkbox"][aria-label="${title}"]`)!.click());

    await select('Private A 1');
    const previous = ui.controls;
    const next = [...ui.host.querySelectorAll<HTMLAnchorElement>('a')].find(
      (link) => link.textContent === ui.m.library_next_page(),
    )!;
    expect(new URL(next.href).searchParams.get('cursor')).toBe(cursor);
    await act(async () => {
      await ui.router.navigate({ href: next.getAttribute('href')! });
    });
    await ui.render(second, { cursor });
    expect(ui.router.latestLocation.search.cursor).toBe(cursor);
    expect(ui.reads).toHaveLength(1);
    await ui.settle(ui.reads.at(-1)!, second);
    await ui.run(() => {});
    expect(previous.isCurrent()).toBe(false);
    expect(ui.controls.rows.map(({ entry }) => entry.subjectId)).toEqual([id(2), id(3)]);
    await select('Private A 2');
    expect(ui.controls.labelTargets.map(({ subjectId }) => subjectId)).toEqual([id(1), id(2)]);

    let replaced = false;
    ui.readLabelReview.mockImplementation(async ({ data }) => ({
      sessionSubject: data.viewer,
      requested: data.search.cursor === cursor ? second.requested : first.requested,
      entries:
        data.search.cursor === cursor
          ? [entryStamp(replaced ? { ...secondEntry, incarnationId: id(999) } : secondEntry), entryStamp(unselected)]
          : [entryStamp(firstEntry)],
    }));
    const label = { id: id(9), name: 'Exact selected label', revision: 7 };
    await ui.run(() => ui.button(ui.m.library_selected_labels_open()).click());
    await ui.debounce();
    await ui.settle(ui.searches.at(-1)!.work, {
      state: 'loaded',
      labels: [label],
      next: null,
      provenance: { viewer: 'A', csrfToken: 'csrf-A', query: '' },
    });
    await ui.run(() =>
      document
        .querySelector('[role="dialog"] [role="checkbox"][aria-label="Exact selected label"]')!
        .closest('label')!
        .querySelector<HTMLInputElement>('input[type="checkbox"]')!
        .click(),
    );
    const reviewAction = ui.dialogButton(ui.m.library_selection_review());
    expect(reviewAction.disabled, document.querySelector('[role="dialog"]')?.textContent ?? '').toBe(false);
    await ui.run(() => reviewAction.click());
    expect(ui.readLabelReview.mock.calls, document.querySelector('[role="dialog"]')?.textContent ?? '').toHaveLength(2);
    const reviewed = [...document.querySelectorAll('[role="dialog"] [data-selection-review-entry]')];
    expect(reviewed.map((row) => row.getAttribute('data-selection-review-entry'))).toEqual([id(1), id(2)]);
    expect(reviewed.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Private A 1'),
      expect.stringContaining('Private A 2'),
    ]);
    expect(ui.assign).not.toHaveBeenCalled();
    expect(ui.dialogButton(ui.m.library_selected_labels_apply()).disabled).toBe(false);

    replaced = true;
    ui.assign.mockRejectedValueOnce(new TypeError('Lost label response'));
    await ui.run(() => ui.dialogButton(ui.m.library_selected_labels_apply()).click());
    const pageReads = [
      { viewer: 'A', search: { orderBy: 'lastActivity', direction: 'desc' } },
      { viewer: 'A', search: { orderBy: 'lastActivity', direction: 'desc', cursor } },
    ];
    expect(ui.readLabelReview.mock.calls.map(([input]) => input.data)).toEqual([...pageReads, ...pageReads]);
    expect(ui.assign.mock.calls.map(([input]) => input.data)).toEqual([
      { intent: 'assign', subjectId: id(1), labelId: label.id, idempotencyKey: expect.any(String) },
    ]);
    expect(ui.controls.labelOutcomes.map(({ subjectId, status }) => [subjectId, status])).toEqual([
      [id(1), 'unknown'],
      [id(2), 'invalid'],
    ]);
    expect(ui.host.querySelector('[data-label-outcome="invalid"]')?.textContent).toContain('Private A 2');
    const original = ui.assign.mock.calls[0]![0];
    expect(new Headers(original.headers).get('x-csrf-token')).toBe('csrf-A');

    const firstLink = [...ui.host.querySelectorAll<HTMLAnchorElement>('a')].find(
      (link) => link.textContent === ui.m.library_window_first(),
    )!;
    await act(async () => {
      await ui.router.navigate({ href: firstLink.getAttribute('href')! });
    });
    await ui.render(first);
    expect(ui.reads).toHaveLength(2);
    await ui.settle(ui.reads.at(-1)!, first);
    await ui.run(() => {});
    expect(ui.host.querySelector('[data-label-outcome="unknown"]')?.textContent).toContain('Private A 1');
    ui.assign.mockResolvedValueOnce({ ok: true, assignment: { id: id(99), revision: 1 } });
    await ui.run(() => ui.button(ui.m.library_selected_labels_retry()).click());
    expect(ui.assign).toHaveBeenCalledTimes(2);
    expect(ui.assign.mock.calls[1]![0].data).toEqual(original.data);
    expect([...new Headers(ui.assign.mock.calls[1]![0].headers)]).toEqual([...new Headers(original.headers)]);
    expect(ui.readLabelReview).toHaveBeenCalledTimes(4);
    expect(ui.controls.labelOutcomes.map(({ subjectId, status }) => [subjectId, status])).toEqual([
      [id(1), 'assigned'],
      [id(2), 'invalid'],
    ]);
    expect(ui.controls.labelTargets.map(({ subjectId }) => subjectId)).toEqual([id(1), id(2)]);
    await ui.run(() => ui.admission(groups.filter((group) => group !== 'library_label.assign')));
    expect(ui.controls.labelTargets).toEqual([]);
    await ui.run(() => ui.admission());
    expect(ui.controls.labelTargets).toEqual([]);
  } finally {
    await ui.close();
  }
});

test('Shelf Undo retry keeps its captured sender, credential, key and receipt through read recovery', async () => {
  const ui = await mount();
  try {
    await ui.run(() => ui.controls.askRemove(id(1)));
    await ui.run(() => {
      void ui.controls.remove();
    });
    ui.restore.mockRejectedValueOnce(new Error('Lost restore response'));
    await ui.run(() => ui.undos[0]!());
    const original = ui.restore.mock.calls[0]![0];
    expect(original.data).toMatchObject({ subjectId: id(1), deletionId: id(80), revision: 8 });
    expect(original.data.idempotencyKey).not.toBe(id(201));
    expect(new Headers(original.headers).get('x-csrf-token')).toBe('csrf-A');
    await ui.run(() => ui.session('A', 'renewed'));
    await ui.refresh();
    await ui.settle(ui.reads.at(-1)!, response('A'));
    expect(ui.restore).toHaveBeenCalledTimes(1);
    ui.restore.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    await ui.run(() => {
      void ui.controls.retryRestore();
    });
    const retry = ui.restore.mock.calls[1]![0];
    expect(retry.data).toEqual(original.data);
    expect([...new Headers(retry.headers)]).toEqual([...new Headers(original.headers)]);
    await ui.run(() => {
      ui.session('B');
      ui.session('A', 'renewed');
    });
    await ui.settle(ui.reads.at(-1)!, response('A'));
    expect(ui.controls.canRetryRestore).toBe(false);
    await ui.run(() => {
      void ui.controls.retryRestore();
    });
    expect(ui.restore).toHaveBeenCalledTimes(2);
  } finally {
    await ui.close();
  }
});
