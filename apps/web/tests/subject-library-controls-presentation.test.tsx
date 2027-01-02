import { installLayoutGlobals } from './support/dom-globals.ts';
import { chooseSelect, selectTrigger } from './support/select';
import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode, useState, type ComponentProps } from 'react';
import type { SubjectLibrarySlotData, SubjectLibraryMutationResponse } from '../src/library/subject-slot-contract';
import type { SubjectSlotCollectionsResult } from '../src/library/subject-collection-journey/chooser-read';
import type { SubjectLabelMutationResult, searchSubjectLabels } from '../src/library/subject-labels';
import * as start from '../.storybook/react-start';

// UNRUN: mounted semantics and transport regressions through the actual owner. Happy DOM has no
// layout engine: these assertions do not establish phone geometry, focus styling or native acceptance.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/subjects/subject/reader', width: 1280, height: 900 });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLDivElement: window.HTMLDivElement,
  HTMLSelectElement: window.HTMLSelectElement,
  PointerEvent: window.PointerEvent,
  KeyboardEvent: window.KeyboardEvent,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  scrollTo: () => {},
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
type SearchPage = Awaited<ReturnType<typeof searchSubjectLabels>>;
type Call<T> = ReturnType<typeof deferred<T>> & { data: Record<string, unknown>; csrf: string | null };
const entries: Call<SubjectLibraryMutationResponse>[] = [];
const labels: Call<SubjectLabelMutationResult>[] = [];
const pickers: Call<SubjectSlotCollectionsResult>[] = [];
const prefixes: Call<SearchPage>[] = [];
const pages: Call<SearchPage>[] = [];
const restores: Call<
  Awaited<ReturnType<(typeof import('../src/library/subject-slot-actions'))['restoreSubjectLibrarySlot']>>
>[] = [];
const undos: (() => void)[] = [];
function hold<T>(calls: Call<T>[], input: { data: object; headers?: HeadersInit }) {
  const call = {
    ...deferred<T>(),
    data: structuredClone(input.data) as Record<string, unknown>,
    csrf: new Headers(input.headers).get('x-csrf-token'),
  };
  calls.push(call);
  return call.promise;
}
mock.module('@tanstack/react-start', () => start);
let actualViewer = 'A';
let actualCredential = 'csrf-A';
const viewerCredential = async () => ({
  status: 'active',
  subject: actualViewer,
  csrfToken: actualCredential,
  accessToken: `native-${actualViewer}`,
});
const sessionEnv = {
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'subject-library',
  WEBSITE_CLIENT_KEY: '{}',
  KERNEL_ORIGIN: 'https://kernel.test',
  SESSIONS: {
    idFromName: (name: string) => name,
    get: () => ({
      credential: viewerCredential,
      credentialIfFresh: viewerCredential,
    }),
  },
};
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () =>
    new Request('https://site.test/en/library', { headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` } }),
}));
mock.module('cloudflare:workers', () => ({ env: sessionEnv }));
const exposureReads: Request[] = [];
const previousKernelOrigin = process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = sessionEnv.KERNEL_ORIGIN;
const previousFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  exposureReads.push(request);
  expect(new URL(request.url).pathname).toBe('/v1/platform/exposure');
  expect(request.headers.get('authorization')).toBe(`Bearer native-${actualViewer}`);
  return Response.json({ admitted });
}) as typeof fetch;
mock.module('../src/library/subject-slot-actions', () => ({
  mutateSubjectLibrarySlot: (input: Parameters<typeof hold>[1]) => hold(entries, input),
  mutateSubjectLabelAction: (input: Parameters<typeof hold>[1]) => hold(labels, input),
  readSubjectLibraryCollections: (input: Parameters<typeof hold>[1]) => hold(pickers, input),
  readSubjectPublicCollections: async () => ({
    state: 'unavailable',
    collections: null,
    next: null,
    count: { kind: 'unknown' },
  }),
  searchSubjectLabelsAction: (input: Parameters<typeof hold>[1]) => hold(prefixes, input),
  restoreSubjectLibrarySlot: (input: Parameters<typeof hold>[1]) => hold(restores, input),
}));
mock.module('../src/library/labels-actions', () => ({
  readSubjectLabelPage: (input: Parameters<typeof hold>[1]) => hold(pages, input),
}));
mock.module('@rezics/ui/undo-toast', () => ({
  undoToast: (_message: string, callback: () => void) => undos.push(callback),
}));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { SubjectLibrarySlot } = await import('../src/library/subject-slot-view');
const { BookReadActionContext } = await import('../src/books/reader/book-read-action-context');
const { m } = await import('../src/paraglide/messages.js');
const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
const { subjectHref } = await import('../src/subject/subject-href');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const subject = { id: id(1), type: 'schema:Book', label: 'Reader' };
const canonical = subjectHref(subject, 'en').href;
const viewer = (subject = 'A', csrfToken = `csrf-${subject}`) => ({ state: 'signed-in' as const, subject, csrfToken });
const admitted = [
  'personal_library',
  'collections',
  'library_entry.restore',
  'library_label.assignment_list',
  'library_label.list',
  'library_label.create',
  'library_label.assign',
  'library_label.unassign',
];
const longLabel = 'Unbroken'.repeat(25);
const multiwordLabel = 'A shared reading label with a complete name '.repeat(5).slice(0, 200);
const longCollection = 'UnbrokenCollection'.repeat(10);
const multiwordCollection = 'Winter reading shared across the whole family '.repeat(4);
const collection = (owner: string) => ({
  id: id(owner === 'A' ? 41 : 42),
  title: `${owner} private Collection`,
  memberCount: 2,
  visibility: 'private' as const,
  curatorAccountId: owner,
  curator: null,
});
const baseline = (owner = 'A'): SubjectLibrarySlotData => ({
  session: 'signed-in',
  csrfToken: `csrf-${owner}`,
  provenance: { viewer: owner, csrfToken: `csrf-${owner}`, subjectId: subject.id, readId: crypto.randomUUID() },
  entryAvailable: true,
  entry: { subjectId: subject.id, state: 'planned', revision: 7, incarnationId: id(10) },
  entryStateLabel: `${owner} private state`,
  stateOptions: [],
  labels: [
    { id: id(20), labelId: id(21), name: longLabel, revision: 9 },
    { id: id(23), labelId: id(24), name: multiwordLabel, revision: 4 },
  ],
  labelRemoveKeys: { [id(20)]: id(30) },
  labelCreateKey: id(31),
  labelAssignKey: id(32),
  labelUndoKey: id(33),
  collectionsLoaded: false,
  collections: null,
  publicCollections: [
    {
      id: id(50),
      title: 'Public Collection',
      curatorAccountId: id(51),
      curator: { id: id(51), handle: 'public-curator', displayName: 'Public curator' },
      multiplicity: 3,
    },
  ],
  publicCollectionsNext: null,
});
const page = (owner: string, query = '', next: string | null = null, cursor?: string): SearchPage => ({
  state: 'loaded',
  labels: [{ id: id(21), name: `${owner} choice`, revision: 1 }],
  next,
  provenance: { viewer: owner, csrfToken: `csrf-${owner}`, query, ...(cursor ? { cursor } : {}) },
});
const host = window.document.createElement('main') as unknown as HTMLElement;
window.document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
let router: ReturnType<typeof createRouter>;
let props: ComponentProps<typeof SubjectLibrarySlot>;
let reading: ComponentProps<typeof BookReadActionContext.Provider>['value'] = null;
let renderProps: ((next: ComponentProps<typeof SubjectLibrarySlot>) => void) | undefined;
function Journey() {
  const [current, setCurrent] = useState(props);
  renderProps = setCurrent;
  return (
    <BookReadActionContext.Provider value={reading}>
      <SubjectLibrarySlot {...current} />
    </BookReadActionContext.Provider>
  );
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function paint(data = props.data) {
  props = { ...props, data };
  await act(async () => {
    root.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>,
    );
    renderProps?.(props);
    await tick();
  });
}
async function observe(owner: string, data?: SubjectLibrarySlotData) {
  actualViewer = owner;
  actualCredential = `csrf-${owner}`;
  await act(async () => {
    client.setQueryData(['session'], viewer(owner));
    await tick();
  });
  if (data) await paint(data);
}
function button(text: string) {
  const node = [...window.document.querySelectorAll('button')].find((node) => node.textContent?.trim() === text);
  expect(node).toBeDefined();
  return node as unknown as HTMLButtonElement;
}
async function click(text: string) {
  await act(async () => {
    button(text).click();
  });
}
async function submit(selector: string) {
  await act(async () => {
    const form = window.document.querySelector(selector);
    expect(form).not.toBeNull();
    form!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
}
async function openLabels() {
  await act(async () => {
    const details = host.querySelector<HTMLDetailsElement>('[data-subject-label-picker-details]')!;
    details.open = true;
    details.dispatchEvent(new window.Event('toggle'));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 270));
  });
}
async function labelName(value: string) {
  await act(async () => {
    const input = host.querySelector('input[name="name"]')!;
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 270));
  });
}
async function openCollections() {
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-add-to-collection]')!.click();
  });
}
beforeEach(async () => {
  entries.length = labels.length = pickers.length = prefixes.length = pages.length = restores.length = undos.length = 0;
  props = { subject, locale: 'en', data: baseline() };
  reading = null;
  renderProps = undefined;
  exposureReads.length = 0;
  actualViewer = 'A';
  actualCredential = 'csrf-A';
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], viewer());
  // A foreign legacy global cache neither opens nor closes the scoped owner.
  client.setQueryData(['exposure', 'viewer'], []);
  client.setQueryData(['exposure', 'anonymous'], ['collections', 'personal_library']);
  notifyManager.setScheduler((callback) => callback());
  router = createRouter({
    routeTree: createRootRoute({ component: Journey }),
    history: createMemoryHistory({ initialEntries: [canonical] }),
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => localizeUrl(url, { locale: 'en' }).href,
    },
  });
  await router.load();
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  mock.restore();
});
afterAll(async () => {
  notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  if (previousKernelOrigin === undefined) delete process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
  else process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = previousKernelOrigin;
  globalThis.fetch = previousFetch;
  await window.happyDOM.close();
  restoreDomGlobals();
});

function scopedKey() {
  const snapshot = browserObservation(client).getSnapshot();
  if (snapshot.state !== 'signed-in') throw new Error('Expected an enrolled observation');
  return viewerExposureQuery(snapshot.observation).queryKey;
}
async function settle() {
  for (let index = 0; index < 8; index++)
    await act(async () => {
      await tick();
    });
}
async function ready(data = baseline()) {
  await paint(data);
  await settle();
}
const retained = (node: unknown) => node as HTMLElement;

function fields(form: Element) {
  return Object.fromEntries(
    [...form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((input) => [input.name, input.value]),
  );
}
async function focusOnly(nodes: HTMLElement[]) {
  const before = [entries.length, labels.length, pickers.length, prefixes.length, pages.length, exposureReads.length];
  await act(async () => {
    for (const node of nodes) {
      node.focus();
      expect(window.document.activeElement).toBe(node);
    }
    await tick();
  });
  expect([entries.length, labels.length, pickers.length, prefixes.length, pages.length, exposureReads.length]).toEqual(
    before,
  );
}
const choices = () => [
  { ...collection('A'), title: multiwordCollection, memberCount: 2 },
  { ...collection('A'), id: id(43), title: longCollection, memberCount: 0 },
  { ...collection('A'), id: id(44), title: 'A private Collection', memberCount: 2 },
];
async function resolveSearch(query = '') {
  await act(async () =>
    prefixes.at(-1)!.resolve({
      ...page('A', query),
      labels: [
        { id: id(27), name: multiwordLabel, revision: 5 },
        { id: id(28), name: longLabel, revision: 6 },
      ],
    }),
  );
}

test('Book reading follows the actual destination even when the shelf state is active', async () => {
  props = { ...props, presentation: 'book' };
  const state = {
    ...baseline(),
    entry: { subjectId: subject.id, state: 'started', revision: 1, incarnationId: id(10) },
    entryStateLabel: 'Started',
    stateOptions: [{ id: 'started', role: 'active', label: { text: 'Started', lang: 'en' } }],
  } satisfies SubjectLibrarySlotData;
  const trigger = () => host.querySelector<HTMLButtonElement>('[data-entry-state-trigger]')!;
  const read = () => host.querySelector<HTMLAnchorElement>('a[data-book-action="read"]');
  await ready(state);
  expect(read()).toBeNull();
  expect(trigger().textContent).toContain('Started');
  expect(host.querySelector('[data-book-action="collection"]')?.textContent).toBe(m.library_subject_add_collection());
  expect(host.querySelector('[data-library-subject-links], [data-public-collections]')).toBeNull();

  let visits = 0;
  reading = {
    href: canonical + '/contents',
    kind: 'contents',
    onClick(event) {
      event.preventDefault();
      visits++;
    },
  };
  await paint();
  expect(read()?.textContent).toBe(m.book_reader_contents());
  expect(read()?.getAttribute('href')).toBe(reading.href);
  await focusOnly([read()!, trigger(), retained(host.querySelector('[data-add-to-collection]'))]);
  await act(async () => read()!.click());
  expect(visits).toBe(1);
  expect(entries).toHaveLength(0);
  expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();
  reading = { kind: 'read', href: '/en/books/' + id(9) + '/read?view=chapter' };
  await paint();
  expect(read()?.textContent).toBe(m.book_subject_read());
  reading = {
    kind: 'resume',
    href: '/en/books/' + id(9) + '/read?occurrence=' + id(6),
    saved: { title: 'La traversée', language: 'fr' },
  };
  await paint();
  expect(read()?.getAttribute('aria-label')).toBe(m.book_reader_checkpoint_resume());
  expect(read()?.textContent).toContain('La traversée');
  expect(read()?.getAttribute('hreflang')).toBe('fr');
  expect(read()?.getAttribute('href')).toBe(reading.href);
  const shelf = trigger();
  expect(shelf.textContent).toContain('Started');
  await act(async () => shelf.click());
  expect(window.document.querySelector('[role="option"][aria-selected="true"]')?.textContent).toContain('Started');
  expect(visits).toBe(1);
});

test('An unsaved work keeps progress and copies available without a Collections panel', async () => {
  props = { ...props, presentation: 'book' };
  await ready({
    ...baseline(),
    entry: null,
    stateOptions: [{ id: 'planned', label: { text: 'Planned', lang: 'en' } }],
  });
  const key = scopedKey();
  await act(async () => client.setQueryData(key, { subject: 'A', admitted: ['personal_library', 'reading_progress'] }));
  await settle();
  expect(host.querySelector('[data-book-action="collection"]')).toBeNull();
  expect(host.querySelector('[data-entry-state-trigger]')?.textContent).toContain(m.library_subject_add());
  expect(host.querySelector('a[href*="/library/progress"]')?.getAttribute('aria-label')).toBe(
    m.library_subject_start_progress(),
  );
  expect(host.querySelector('a[href*="/library/copies"]')?.textContent).toBe(m.library_subject_your_copies());
  expect(entries).toHaveLength(0);
});

test.each(['uncertain save', 'lost permission', 'viewer replacement'] as const)(
  'Book save confirmation retires after %s',
  async (replacement) => {
    props = { ...props, presentation: 'book' };
    const start = {
      ...baseline(),
      entry: null,
      stateOptions: [
        { id: 'planned', label: { text: 'Planned', lang: 'en' } },
        { id: 'completed', label: { text: 'Completed', lang: 'en' } },
      ],
    };
    const result = () => window.document.querySelector('[data-slot="book-library-save-result"] [role="status"]');
    await ready(start);
    expect(result()).toBeNull();
    await chooseSelect(selectTrigger(retained(window.document.body)), 'Planned');
    expect(window.document.querySelector('[data-entry-state-review-card]')).toBeNull();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.data).toMatchObject({ subjectId: subject.id, action: 'save', state: 'planned' });
    expect(result()).toBeNull();
    await act(async () =>
      entries[0]!.resolve({
        result: 'saved',
        entry: { subjectId: subject.id, state: 'planned', audience: 'public', revision: 1, incarnationId: id(10) },
      }),
    );
    expect(result()?.textContent).toBe(
      [m.library_subject_state_saved({ state: 'Planned' }), m.library_visibility_public()].join(' · '),
    );
    expect(window.document.activeElement?.hasAttribute('data-entry-state-trigger')).toBe(true);

    if (replacement === 'uncertain save') {
      await chooseSelect(selectTrigger(retained(window.document.body)), 'Completed');
      expect(result()).toBeNull();
      const original = entries[1]!.data;
      expect(original).toMatchObject({ action: 'save', state: 'completed', revision: 1, incarnationId: id(10) });
      await act(async () => entries[1]!.resolve({ result: 'unavailable' }));
      expect(result()).toBeNull();
      expect(selectTrigger(retained(window.document.body)).disabled).toBe(true);
      await click(m.library_entry_review_retry());
      expect(entries[2]!.data).toEqual(original);
      expect(entries[2]!.csrf).toBe(entries[1]!.csrf);
      await act(async () =>
        entries[2]!.resolve({
          result: 'saved',
          entry: { subjectId: subject.id, state: 'completed', revision: 2, incarnationId: id(10) },
        }),
      );
      expect(result()?.textContent).toBe(m.library_subject_state_saved({ state: 'Completed' }));
    } else if (replacement === 'lost permission') {
      const key = scopedKey();
      await act(async () => client.setQueryData(key, { subject: 'A', admitted: ['collections'] }));
      expect(result()).toBeNull();
    } else {
      await observe('B', baseline('B'));
      expect(result()).toBeNull();
      await observe('A', baseline());
      expect(result()).toBeNull();
    }
  },
);

test('Complete Collection names, native order and literal zero survive focus, and retry keeps the original destination', async () => {
  await ready();
  expect([entries.length, labels.length, pickers.length, prefixes.length]).toEqual([0, 0, 0, 0]);
  await focusOnly([retained(host.querySelector('[data-add-to-collection]'))]);
  await openCollections();
  expect(pickers).toHaveLength(1);
  expect(pickers[0]!.data).toEqual({ subjectId: subject.id, subjectType: subject.type });
  await act(async () =>
    pickers[0]!.resolve({
      state: 'loaded',
      collections: choices(),
      provenance: { viewer: 'A', csrfToken: 'csrf-A' },
    }),
  );
  const buttons = [...window.document.querySelectorAll('[data-collection-rows] [aria-pressed]')].map(retained);
  expect(buttons.map((node) => node.querySelector('[data-collection-title]')?.textContent)).toEqual(
    choices().map((row) => row.title),
  );
  expect(buttons[1]?.textContent).toContain(m.library_collection_item_count({ count: '0' }));
  await focusOnly(buttons);
  await act(async () => buttons[1]!.click());
  await click(m.library_subject_add_private());
  const original = entries[0]!.data;
  expect(original).toEqual({
    intent: 'member',
    expectedReader: 'A',
    expectedCredential: 'csrf-A',
    expectedVisibility: 'private',
    subjectId: subject.id,
    collectionId: id(43),
    idempotencyKey: expect.any(String),
  });
  expect(entries[0]!.csrf).toBe('csrf-A');
  await act(async () => entries[0]!.reject(new Error('Unknown member outcome')));
  expect(window.document.body.textContent).toContain(m.library_subject_add_unconfirmed());
  await focusOnly([button(m.library_subject_retry_add())]);
  await click(m.library_subject_retry_add());
  expect(entries[1]!.data).toEqual(original);
  await act(async () => entries[1]!.resolve({ result: 'added' }));
  expect(window.document.body.textContent).toContain(m.library_subject_collection_added());
});

test('Two long Label identities keep their anchors while one exact assignment is reviewed, kept or removed with native Undo revision', async () => {
  await ready();
  expect(longLabel.length).toBe(200);
  expect(multiwordLabel.length).toBe(200);
  const chips = [...host.querySelectorAll<HTMLElement>('[data-subject-label-chip]')];
  expect(chips.map((chip) => chip.querySelector('a')!.textContent)).toEqual([longLabel, multiwordLabel]);
  const link = chips[0]!.querySelector('a')!;
  const form = chips[0]!.querySelector('form')!;
  const remove = form.querySelector('button')!;
  const readsBeforeReview = exposureReads.length;
  expect(link.getAttribute('href')).toBe(`/en/library?label=${id(21)}`);
  expect(link.querySelector('button, form')).toBeNull();
  expect(form.closest('a')).toBeNull();
  expect(remove.getAttribute('aria-label')).toBe(m.library_subject_label_remove({ name: longLabel }));
  expect(form.getAttribute('action')).toBe(canonical);
  expect(form.getAttribute('method')).toBe('post');
  expect(fields(form)).toEqual({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    idempotencyKey: id(30),
    revision: '9',
    csrf_token: 'csrf-A',
  });
  await focusOnly([link, remove, retained(host.querySelector('[data-subject-label-picker-details] summary'))]);
  link.addEventListener('click', (event) => event.preventDefault(), { once: true });
  await act(async () => link.click());
  expect(labels).toHaveLength(0);
  await submit('[data-subject-label-remove]');
  expect(labels).toHaveLength(0);
  expect(prefixes).toHaveLength(0);
  expect(pages).toHaveLength(0);
  expect(exposureReads).toHaveLength(readsBeforeReview);
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  const review = host.querySelector<HTMLElement>('[data-subject-label-review-card]')!;
  expect(review.textContent).toContain(longLabel);
  expect(review.textContent).toContain(subject.label);
  expect(window.document.activeElement).toBe(review.querySelector('[data-subject-label-review-confirm]'));
  const reviewActions = [...review.querySelectorAll<HTMLButtonElement>('button')];
  expect(reviewActions).toHaveLength(2);
  await focusOnly(reviewActions);
  expect(fields(form)).toEqual({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    idempotencyKey: id(30),
    revision: '9',
    csrf_token: 'csrf-A',
  });
  await click(m.library_subject_label_review_keep());
  expect(host.querySelector('[data-subject-label-review-card]')).toBeNull();
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  expect(window.document.activeElement).toBe(remove);
  expect(labels).toHaveLength(0);
  expect(prefixes).toHaveLength(0);
  expect(pages).toHaveLength(0);
  expect(exposureReads).toHaveLength(readsBeforeReview);
  await submit('[data-subject-label-remove]');
  expect(labels).toHaveLength(0);
  await click(m.library_subject_label_review_remove());
  expect(labels[0]!.data).toEqual({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    idempotencyKey: id(30),
    revision: 9,
  });
  expect(remove.disabled).toBe(true);
  expect(labels[0]!.csrf).toBe('csrf-A');
  await act(async () => labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 }));
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(1);
  expect(host.textContent).toContain(multiwordLabel);
  expect(undos).toHaveLength(0);
  const undo = host.querySelector('[data-label-undo]')!;
  const undoFields = fields(undo);
  expect(undo.getAttribute('method')).toBe('post');
  expect(undo.getAttribute('action')).toBe(canonical);
  const status = undo.querySelector('[role="status"]')!;
  expect(status.textContent).toBe(m.library_subject_label_removed({ name: longLabel }));
  expect(status.textContent).not.toContain(multiwordLabel);
  expect(undo.querySelector('button')?.getAttribute('aria-describedby')).toBe(status.id);
  expect(undoFields).toEqual({
    intent: 'restore',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    revision: '12',
    csrf_token: 'csrf-A',
    idempotencyKey: expect.any(String),
  });
  expect(undoFields.idempotencyKey).not.toBe(id(30));
  await focusOnly([button(m.library_subject_label_undo())]);
  await submit('[data-label-undo]');
  expect(labels[1]!.data).toEqual({
    intent: 'restore',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    revision: 12,
    idempotencyKey: undoFields.idempotencyKey,
  });
  await act(async () =>
    labels[1]!.resolve({
      ok: true,
      assignment: { id: id(20), revision: 13 },
      label: { id: id(21), name: longLabel, revision: 1 },
    }),
  );
  expect(host.textContent).toContain(longLabel);
  expect(host.querySelector('[data-label-undo]')).toBeNull();
});

test('Reviewing an assigned Label opens its own removal confirmation and Keep returns to that exact choice', async () => {
  await ready();
  await openLabels();
  await act(async () =>
    prefixes.at(-1)!.resolve({
      ...page('A', ''),
      labels: [
        { id: id(27), name: longLabel.slice(0, -1) + 's', revision: 2 },
        { id: id(21), name: longLabel, revision: 6 },
      ],
    }),
  );
  await click(longLabel);
  const review = host.querySelector('[data-subject-label-review]')!;
  expect(review.querySelector('a')?.getAttribute('href')).toBe(`/en/library?label=${id(21)}`);
  expect(review.querySelector('[data-subject-label-review-apply]')).toBeNull();
  const trigger = button(m.library_subject_label_unassign_review_heading());
  await focusOnly([trigger]);
  await act(async () => trigger.click());
  expect(window.document.activeElement).toBe(host.querySelector('[data-subject-label-review-confirm]'));
  await click(m.library_subject_label_review_keep());
  expect(window.document.activeElement).toBe(trigger);
  expect(host.querySelector('[data-subject-label-review]')).toBe(review);
  await act(async () => trigger.click());
  expect(labels).toHaveLength(0);
  await click(m.library_subject_label_review_remove());
  expect(labels[0]!.data).toEqual({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    idempotencyKey: id(30),
    revision: 9,
  });
  await act(async () => labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 }));
  expect(host.querySelector('[data-label-undo]')?.textContent).toContain(longLabel);
  expect(host.querySelector('[data-subject-label-chip] a')?.textContent).toBe(multiwordLabel);
});

test('Existing and create Label choices expose their whole names, keep search order, cancel independently and dispatch only the chosen immutable command', async () => {
  await ready();
  await openLabels();
  await resolveSearch();
  const list = host.querySelector('ul[aria-label]')!;
  expect([...list.querySelectorAll('button')].map((node) => node.textContent)).toEqual([multiwordLabel, longLabel]);
  const picker = host.querySelector('[data-subject-label-picker]')!;
  expect(fields(picker)).toEqual({
    intent: 'assign-by-name',
    subjectId: subject.id,
    idempotencyKey: id(32),
    createKey: id(31),
    csrf_token: 'csrf-A',
  });
  await focusOnly([button(longLabel), button(multiwordLabel), button(m.library_collection_cancel())]);
  await click(m.library_collection_cancel());
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-subject-label-picker]')).toBeNull();
  expect(window.document.activeElement).toBe(host.querySelector('[data-subject-label-picker-details] summary'));
  await openLabels();
  await resolveSearch();
  await click(longLabel);
  expect(labels).toHaveLength(0);
  const review = host.querySelector('[data-subject-label-review]')!;
  expect(review.textContent).toContain(longLabel);
  // The already assigned chip has the same text but a different native ID.
  expect(review.querySelector('a')?.getAttribute('href')).toBe(`/en/library?label=${id(28)}`);
  expect(review.textContent).not.toContain(m.library_subject_label_unassign_review_heading());
  await click(m.library_subject_label_review_discard());
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-subject-label-review]')).toBeNull();
  expect(window.document.activeElement).toBe(button(longLabel));
  await click(longLabel);
  await click(m.library_subject_label_review_edit());
  expect(button(longLabel).getAttribute('aria-pressed')).toBe('true');
  expect(window.document.activeElement).toBe(button(longLabel));
  await click(longLabel);
  await click(m.library_subject_label_review_apply());
  expect(labels[0]!.data).toEqual({
    intent: 'capture-assign',
    expectedLabelRevision: 6,
    subjectId: subject.id,
    labelId: id(28),
    idempotencyKey: id(32),
  });
  await act(async () => labels[0]!.resolve({ ok: true, assignment: { id: id(29), revision: 1 } }));
  await openLabels();
  const name = 'New family reading '.repeat(11).slice(0, 200).trim();
  await labelName(name);
  await act(async () => prefixes.at(-1)!.resolve({ ...page('A', name), labels: [] }));
  const create = button(m.library_subject_label_create({ name }));
  expect(create.textContent).toBe(m.library_subject_label_create({ name }));
  await focusOnly([create, pickerSubmit()]);
  await click(create.textContent!);
  expect(labels).toHaveLength(1);
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain(name);
  expect(host.querySelector('[data-subject-label-review] a')).toBeNull();
  await click(m.library_subject_label_review_edit());
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe(name);
  expect(window.document.activeElement).toBe(host.querySelector('input[name="name"]'));
  await click(m.library_subject_label_create({ name }));
  await click(m.library_subject_label_review_apply());
  expect(labels[1]!.data).toEqual({
    intent: 'create-and-assign',
    subjectId: subject.id,
    name,
    createKey: id(31),
    idempotencyKey: expect.any(String),
  });
  expect(labels[1]!.data.idempotencyKey).not.toBe(id(32));
  await act(async () => labels[1]!.resolve({ ok: false, reason: 'capacity' }));
  expect(host.textContent).toContain(m.library_subject_label_capacity());
});

test('a lost create gate leaves an existing Label review and its admitted assignment available beside neighboring actions', async () => {
  await ready();
  await openLabels();
  await resolveSearch();
  await click(longLabel);
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain(longLabel);
  await act(async () => {
    client.setQueryData(scopedKey(), {
      subject: 'A',
      admitted: admitted.filter((gate) => gate !== 'library_label.create'),
    });
    await tick();
  });
  await settle();
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain(longLabel);
  expect(button(m.library_subject_label_review_apply()).disabled).toBe(false);
  expect(host.querySelector('[data-library-entry]')).not.toBeNull();
  expect(host.querySelector('[data-add-to-collection]')).not.toBeNull();
  await click(m.library_subject_label_review_apply());
  expect(labels[0]!.data).toEqual({
    intent: 'capture-assign',
    expectedLabelRevision: 6,
    subjectId: subject.id,
    labelId: id(28),
    idempotencyKey: id(32),
  });
  await act(async () => labels[0]!.resolve({ ok: true, assignment: { id: id(29), revision: 1 } }));
});

test('an assignment replacement retires the review while unassignment stays independent of picker gates', async () => {
  await ready();
  await submit('[data-subject-label-remove]');
  expect(host.querySelector('[data-subject-label-review-card]')).not.toBeNull();
  const replacement = {
    ...props.data,
    provenance: { ...props.data.provenance!, readId: 'replacement-label-read' },
    labels: props.data.labels!.map((row, index) =>
      index === 0 ? { ...row, id: id(29), revision: row.revision + 1 } : row,
    ),
  };
  await paint(replacement);
  await settle();
  expect(host.querySelector('[data-subject-label-review-card]')).toBeNull();
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  expect(fields(host.querySelector('[data-subject-label-remove]')!)).toMatchObject({
    assignmentId: id(29),
    revision: '10',
  });
  expect(labels).toHaveLength(0);

  const queryKey = scopedKey();
  const exposure = client.getQueryData(queryKey) as { subject: string; admitted: string[] };
  const withoutUnassign = exposure.admitted.filter((operation) => operation !== 'library_label.unassign');
  await act(async () => {
    client.setQueryData(queryKey, { ...exposure, admitted: withoutUnassign });
    await tick();
  });
  await settle();
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  expect(host.querySelectorAll('[data-subject-label-remove]')).toHaveLength(0);

  const withUnassign = [...withoutUnassign, 'library_label.unassign'];
  await act(async () => {
    client.setQueryData(queryKey, { ...exposure, admitted: withUnassign });
    await tick();
  });
  await settle();
  await submit('[data-subject-label-remove]');
  const review = host.querySelector('[data-subject-label-review-card]')!;
  const withoutPicker = withUnassign.filter(
    (operation) => !['library_label.list', 'library_label.assign', 'library_label.create'].includes(operation),
  );
  await act(async () => {
    client.setQueryData(queryKey, { ...exposure, admitted: withoutPicker });
    await tick();
  });
  await settle();
  expect(host.querySelector('[data-subject-label-review-card]')).toBe(review);
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  await click(m.library_subject_label_review_remove());
  expect(labels[0]!.data).toMatchObject({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(29),
    revision: 10,
  });
  await act(async () => labels[0]!.resolve({ ok: false, reason: 'conflict' }));
  await settle();
  expect(host.textContent).toContain(m.library_subject_label_unassign_conflict());
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  expect(host.querySelector('[data-label-undo]')).toBeNull();

  const currentRead = {
    ...replacement,
    provenance: { ...replacement.provenance!, readId: 'conflict-current-read' },
    labels: replacement.labels!.map((row) => (row.id === id(29) ? { ...row, revision: 11 } : row)),
  };
  await paint(currentRead);
  await settle();
  expect(fields(host.querySelector('[data-subject-label-remove]')!)).toMatchObject({ revision: '11' });
  await submit('[data-subject-label-remove]');
  expect(host.querySelector('[data-subject-label-review-card]')?.textContent).toContain(longLabel);
  expect(host.querySelector('[data-subject-label-review-card]')?.textContent).toContain(subject.label);
  expect(labels).toHaveLength(1);
});

test('A/B/A retirement keeps an uncertain Label write out of the returned visit and ignores its late result', async () => {
  await ready();
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  expect(labels).toHaveLength(1);
  const original = structuredClone(labels[0]!.data);
  await observe('B', baseline('B'));
  await settle();
  expect(host.querySelector('[data-subject-label-review-card]')).toBeNull();
  expect(host.querySelector('[data-label-undo]')).toBeNull();
  expect(host.querySelector('[data-subject-label-retry]')).toBeNull();
  expect(host.querySelector('[data-subject-label-pending-origin]')?.textContent).toBe(
    m.library_subject_label_pending_origin(),
  );
  await observe('A', baseline('A'));
  await settle();
  expect(host.querySelector('[data-subject-label-review-card]')).toBeNull();
  expect(host.querySelector('[data-label-undo]')).toBeNull();
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
  expect(host.querySelector('[data-subject-label-pending-origin]')?.textContent).toBe(
    m.library_subject_label_pending_origin(),
  );
  await act(async () => labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 41 }));
  await settle();
  expect(labels).toHaveLength(1);
  expect(labels[0]!.data).toEqual(original);
  expect(host.querySelector('[data-label-undo]')).toBeNull();
  expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(2);
});

test('a private Label review cannot return after viewer A to B to A retirement', async () => {
  await ready();
  await openLabels();
  await resolveSearch();
  await click(longLabel);
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain(longLabel);
  expect(labels).toHaveLength(0);
  await observe('B', { ...baseline('B'), labels: [] });
  expect(host.querySelector('[data-subject-label-review]')).toBeNull();
  await observe('A', { ...baseline(), labels: [] });
  expect(host.querySelector('[data-subject-label-review]')).toBeNull();
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-library-entry]')).not.toBeNull();
});

function pickerSubmit() {
  return host.querySelector<HTMLButtonElement>('[data-subject-label-picker] button[type="submit"]')!;
}

test('Uncertain Label removal retries only its original request and credential, without render or focus retry', async () => {
  await ready();
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  const original = labels[0]!.data;
  await act(async () => labels[0]!.reject(new Error('Unknown Label outcome')));
  expect(host.textContent).toContain(m.library_subject_label_steps_retry());
  expect(host.textContent).toContain(longLabel);
  expect(labels).toHaveLength(1);
  await focusOnly([button(m.library_subject_label_retry_original())]);
  await click(m.library_subject_label_retry_original());
  expect(labels[1]!.data).toEqual(original);
  expect(labels[1]!.csrf).toBe('csrf-A');
  await act(async () => labels[1]!.resolve({ ok: false, reason: 'unavailable' }));
  expect(host.textContent).toContain(m.library_subject_label_steps_retry());
  await click(m.library_subject_label_retry_original());
  expect(labels[2]!.data).toEqual(original);
  expect(labels[2]!.csrf).toBe('csrf-A');
  await act(async () => labels[2]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 }));
  const undo = host.querySelector('[data-label-undo]')!;
  const undoFields = fields(undo);
  expect(undoFields).toMatchObject({
    intent: 'restore',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    revision: '12',
    csrf_token: 'csrf-A',
  });
  expect(undoFields.idempotencyKey).not.toBe(original.idempotencyKey);
  const outcomes = [
    ['restore-occupied', m.library_subject_label_restore_occupied()],
    ['restore-stale', m.library_subject_label_restore_stale()],
    ['restore-expired', m.library_subject_label_restore_expired()],
    ['restore-capacity', m.library_subject_label_restore_capacity()],
  ] as const;
  for (const [reason, message] of outcomes) {
    await submit('[data-label-undo]');
    expect(labels.at(-1)!.data).toEqual({
      intent: 'restore',
      subjectId: subject.id,
      labelId: id(21),
      assignmentId: id(20),
      revision: 12,
      idempotencyKey: undoFields.idempotencyKey,
    });
    await act(async () => labels.at(-1)!.resolve({ ok: false, reason }));
    expect(host.textContent).toContain(message);
    expect(host.querySelector('[data-label-undo]')).not.toBeNull();
    expect(host.querySelectorAll('[data-subject-label-chip]')).toHaveLength(1);
  }
});

test('Viewer replacement and admission/address ABA retire held choices, remove and Undo without incidental dispatch or late invalidation', async () => {
  await ready({ ...baseline(), collectionsLoaded: true, collections: choices() });
  await openCollections();
  const oldChoice = retained(window.document.querySelectorAll('[data-collection-rows] [aria-pressed]')[1]);
  await act(async () => oldChoice.click());
  await click(m.library_subject_add_private());
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  await openLabels();
  await observe('B');
  await settle();
  expect(host.querySelector('[data-subject-labels]')).toBeNull();
  const invalidation = spyOn(client, 'invalidateQueries');
  const routeInvalidation = spyOn(router, 'invalidate');
  await act(async () => {
    oldChoice.click();
    entries[0]!.resolve({ result: 'added' });
    labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 });
    prefixes[0]!.resolve(page('A'));
  });
  expect(entries).toHaveLength(1);
  expect(labels).toHaveLength(1);
  expect(undos).toHaveLength(0);
  expect(window.document.body.textContent).not.toContain(longCollection);
  expect(invalidation).not.toHaveBeenCalled();
  expect(routeInvalidation).not.toHaveBeenCalled();
  invalidation.mockRestore();
  routeInvalidation.mockRestore();
  await observe('A');
  await ready();
  const retainedForm = retained(host.querySelector('[data-subject-label-remove]'));
  await act(async () => {
    const key = scopedKey();
    client.setQueryData(key, { subject: 'A', admitted: admitted.filter((gate) => gate !== 'library_label.unassign') });
    retainedForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    client.setQueryData(key, { subject: 'A', admitted });
  });
  await settle();
  expect(labels).toHaveLength(1);
  expect(host.querySelector('[data-subject-labels]')).not.toBeNull();
  await ready();
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  await act(async () => labels[1]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 }));
  const oldUndo = retained(host.querySelector('[data-label-undo]'));
  await act(async () => {
    await router.navigate({ href: `${canonical}/credits?cursor=next` });
    await router.navigate({ href: canonical });
    oldUndo.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(labels).toHaveLength(2);
  expect(host.querySelector('[data-label-undo]')).toBeNull();
});
