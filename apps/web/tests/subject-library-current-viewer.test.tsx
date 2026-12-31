import { numberedPageButton } from './support/numbered-page';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { chooseSelect, selectTrigger } from './support/select';
import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { act, useState, type ComponentProps } from 'react';
import { renderToString } from 'react-dom/server';
import type { SubjectLibrarySlotData, SubjectLibraryMutationResponse } from '../src/library/subject-slot-contract';
import type { SubjectSlotCollectionsResult } from '../src/library/subject-collection-journey/chooser-read';
import type { SubjectLabelMutationResult, searchSubjectLabels } from '../src/library/subject-labels.ts';
import type { SessionEnv } from '../src/session/client';
import * as start from '../.storybook/react-start';

// Mounted DOM and session composition with deferred BFF responses.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/subjects/subject/reader', width: 1280, height: 900 });
const restoreDomGlobals = installLayoutGlobals(window, {
  scrollTo: window.scrollTo.bind(window),
  HTMLDivElement: window.HTMLDivElement,
  PointerEvent: window.PointerEvent,
  KeyboardEvent: window.KeyboardEvent,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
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
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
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
const { QueryClient, notifyManager } = await import('@tanstack/react-query');
const { LibraryQueryProvider } = await import('./helpers/library-query');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { SubjectLibrarySlot } = await import('../src/library/subject-slot-view');
const { SubjectLibraryLeaf } = await import('../src/features/pages/subject-library-leaf');
const queries = await import('../src/features/pages/subject-queries');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
let stopExposure: () => void;
function admit(groups: readonly string[]) {
  const current = browserObservation(client).getSnapshot();
  if (current.state !== 'signed-in') throw new Error('Missing Subject viewer');
  client.setQueryData(viewerExposureQuery(current.observation).queryKey, {
    subject: current.observation.subject,
    admitted: groups,
  });
}
const { useSession } = await import('../src/session/query');
const { m } = await import('../src/paraglide/messages.js');
const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
const { subjectHref } = await import('../src/subject/subject-href');
const { duringPublicCacheRender } = await import('../src/security/page-cache');
const { loadSubjectLabelDocument, loadSubjectLibrarySlot } = await import('../src/library/subject-slot-read');
const { loadSubjectLibraryCollections } = await import('../src/library/subject-collection-journey/chooser-read');
const { searchSubjectLabels: realSearch } = await import('../src/library/subject-labels.ts');
const { createKernelClient } = await import('@rezics/client');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const subject = { id: id(1), type: 'schema:Book', label: 'Reader' };
const canonical = subjectHref(subject, 'en').href;
const viewer = (subject = 'A', csrfToken = `csrf-${subject}`) => ({ state: 'signed-in' as const, subject, csrfToken });
const admitted = [
  'personal_library',
  'collections',
  'library_entry.restore',
  'library_entry.delete',
  'library_label.assignment_list',
  'library_label.list',
  'library_label.create',
  'library_label.assign',
  'library_label.unassign',
];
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
  labels: [{ id: id(20), labelId: id(21), name: `${owner} private label`, revision: 9 }],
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
const editable = (owner = 'A'): SubjectLibrarySlotData => ({
  ...baseline(owner),
  stateOptions: [
    { id: 'planned', label: { text: `${owner} private state`, lang: 'en' } },
    { id: 'completed', label: { text: 'Finished reading', lang: 'en' } },
  ],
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
let renderProps: ((next: ComponentProps<typeof SubjectLibrarySlot>) => void) | undefined;
let leaf = false;
function Journey() {
  const [current, setCurrent] = useState(props);
  renderProps = setCurrent;
  const session = useSession();
  return leaf ? (
    <SubjectLibraryLeaf
      frame={{
        id: current.subject.id,
        type: current.subject.type,
        title: { text: current.subject.label },
        summary: null,
      }}
      locale={current.locale}
      session={session}
    />
  ) : (
    <SubjectLibrarySlot {...current} />
  );
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function paint(data = props.data) {
  props = { ...props, data };
  await act(async () => {
    root.render(
      <LibraryQueryProvider client={client}>
        <RouterProvider router={router} />
      </LibraryQueryProvider>,
    );
    renderProps?.(props);
    await tick();
  });
}
async function observe(owner: string, data?: SubjectLibrarySlotData) {
  await act(async () => {
    client.setQueryData(['session'], viewer(owner));
    admit(admitted);
    await tick();
  });
  if (data) await paint(data);
}
function button(text: string) {
  const node = [...window.document.querySelectorAll('button')].find((node) => node.textContent?.trim() === text);
  expect(node, text).toBeDefined();
  return node as unknown as HTMLButtonElement;
}
async function click(text: string) {
  await act(async () => {
    button(text).click();
  });
}
async function confirmRemoval() {
  await click(m.library_entry_management_remove());
  const review = host.querySelector('[data-entry-removal-review]')!;
  const confirm = [...review.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === m.library_entry_management_remove(),
  );
  expect(confirm).toBeDefined();
  await act(async () => confirm!.click());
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
    const details = document.querySelector<HTMLDetailsElement>('[data-subject-label-picker-details]')!;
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
async function privateStep() {
  await act(async () => document.querySelector<HTMLButtonElement>('[data-subject-private-tools]')!.click());
}
async function expectPrivateLabel() {
  expect(host.textContent).not.toContain('A private label');
  if (!host.querySelector('[data-subject-label-access][aria-expanded="true"]')) await openCollections();
  await privateStep();
  expect(document.querySelector('[data-subject-labels]')?.textContent).toContain('A private label');
  await privateStep();
}
function noPrivate(owner: string, publicAdmitted = true) {
  expect(window.document.body.textContent).not.toContain(`${owner} private`);
  expect(host.querySelector('[data-library-entry]')).toBeNull();
  expect(host.querySelector('[data-subject-labels]')).toBeNull();
  expect(host.querySelector('[data-add-to-collection]')).toBeNull();
  if (publicAdmitted) expect(host.textContent).toContain('Public Collection');
}
beforeEach(async () => {
  entries.length = labels.length = pickers.length = prefixes.length = pages.length = restores.length = undos.length = 0;
  props = { subject, locale: 'en', data: baseline() };
  renderProps = undefined;
  leaf = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], viewer());
  stopExposure = browserObservation(client).subscribe(() => {});
  admit(admitted);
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
  stopExposure();
  client.clear();
  mock.restore();
});
afterAll(async () => {
  notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('the private document renders admitted native label forms and retires them in the browser', async () => {
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'subject-library',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        credential: async () => ({ status: 'active', subject: name, csrfToken: 'document-csrf', accessToken: name }),
      }),
    },
  } as unknown as Partial<SessionEnv>;
  const nativeReads: string[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      const owner = request.headers.get('authorization')?.slice(7, 8);
      nativeReads.push(`${owner} ${path}`);
      if (path === '/v1/platform/exposure') return Response.json({ admitted: owner === 'c' ? [] : admitted });
      return Response.json({
        assignments: owner === 'a' ? [{ ...baseline().labels![0], label: { name: 'Document owner label' } }] : [],
      });
    }) as typeof fetch,
  });
  const undo = { assignmentId: id(23), labelId: id(24), revision: 5 };
  const requestFor = (owner?: string) =>
    new Request(`https://site.test${canonical}`, {
      headers: owner ? { cookie: `__Host-rezics_session=${owner.repeat(43)}` } : {},
    });
  const read = (owner?: string) =>
    loadSubjectLabelDocument(
      native,
      requestFor(owner),
      env,
      subject.id,
      owner === 'a' ? 'label-removed' : undefined,
      owner === 'a' ? undo : undefined,
      owner === 'a' ? id(35) : undefined,
    );
  const documentClient = new QueryClient();
  const html = () =>
    renderToString(
      <LibraryQueryProvider client={documentClient}>
        <RouterProvider router={router} />
      </LibraryQueryProvider>,
    );
  const ownerDocument = await read('a');
  props = { ...props, documentLabels: ownerDocument };
  const document = html();
  const template = window.document.createElement('template');
  template.innerHTML = document;
  expect(template.content.querySelector('[data-subject-label-picker-details] > summary')).not.toBeNull();
  const form = template.content.querySelector('form[data-subject-label-picker]');
  expect(form?.getAttribute('action')).toBe(canonical);
  expect(form?.querySelector('button[type="submit"]')?.hasAttribute('disabled')).toBe(false);
  expect(document).toContain('data-subject-label-remove');
  expect(document).toContain('data-label-undo');
  expect(document).toContain(`value="${id(35)}"`);
  expect(document).toContain('value="document-csrf"');
  expect(document).toContain('Document owner label');
  props = { ...props, documentLabels: await read('b') };
  expect(html()).not.toContain('Document owner label');
  expect(await read()).toBeUndefined();
  expect(await read('c')).toBeUndefined();
  const publicRequest = requestFor('a');
  await expect(
    duringPublicCacheRender(publicRequest, () => loadSubjectLabelDocument(native, publicRequest, env, subject.id)),
  ).rejects.toThrow('publicCache route');
  expect(nativeReads).toEqual([
    'a /v1/platform/exposure',
    'a /v1/libraryLabelAssignments',
    'b /v1/platform/exposure',
    'b /v1/libraryLabelAssignments',
    'c /v1/platform/exposure',
  ]);
  props = { ...props, documentLabels: ownerDocument };
  client.setQueryData(['session'], viewer('B'));
  await paint();
  expect(host.textContent).not.toContain('Document owner label');
  expect(host.querySelector('[data-label-undo]')).toBeNull();
});

test('Actual same-read provenance, including empty results, is required by the mounted owner and retired immediately on observed replacement', async () => {
  const nativeReads: Request[] = [];
  let credentialReads = 0;
  let state = 'active';
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'subject-library',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({
        credential: async () => {
          credentialReads++;
          return state === 'active'
            ? { status: 'active', subject: 'A', csrfToken: 'csrf-A', accessToken: 'native-A' }
            : { status: state };
        },
      }),
    },
  } as unknown as Partial<SessionEnv>;
  const native = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      nativeReads.push(request);
      const url = new URL(request.url);
      if (url.pathname === `/v1/subjects/${subject.id}/collections`)
        return Response.json({ collections: baseline().publicCollections, next: null });
      expect(request.headers.get('authorization')).toBe('Bearer native-A');
      if (url.pathname === `/v1/libraryEntries/${subject.id}`) return new Response(null, { status: 404 });
      if (url.pathname === '/v1/platform/exposure') return Response.json({ admitted });
      if (url.pathname === '/v1/libraryLabelAssignments') return Response.json({ assignments: [] });
      if (url.pathname === '/v1/collections') return Response.json({ collections: [collection('A')], next: null });
      if (url.pathname === '/v1/libraryLabels') return Response.json({ labels: [], next: null });
      throw new Error(`Unexpected private read ${request.url}`);
    }) as typeof fetch,
  });
  const request = () =>
    new Request(`https://site.test${canonical}`, { headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` } });
  const loaded = await loadSubjectLibrarySlot(native, request(), env, subject.id);
  expect(credentialReads).toBe(1);
  expect(loaded.provenance).toMatchObject({ viewer: 'A', csrfToken: 'csrf-A', subjectId: subject.id });
  expect(loaded.entry).toBeNull();
  const picker = await loadSubjectLibraryCollections(native, request(), env);
  expect(picker.provenance).toEqual({ viewer: 'A', csrfToken: 'csrf-A' });
  const searched = await realSearch({
    client: native,
    request: request(),
    sessionEnv: env,
    query: 'literal',
    cursor: 'signed-next',
  });
  expect(searched.provenance).toEqual({ viewer: 'A', csrfToken: 'csrf-A', query: 'literal', cursor: 'signed-next' });
  expect(credentialReads).toBe(3);
  state = 'unavailable';
  nativeReads.length = 0;
  await loadSubjectLibrarySlot(native, request(), env, subject.id);
  await loadSubjectLibraryCollections(native, request(), env);
  await realSearch({ client: native, request: request(), sessionEnv: env, query: '' });
  expect(nativeReads.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/subjects/${subject.id}/collections`,
  ]);
  await paint({ ...baseline(), ...loaded, collections: picker.collections, collectionsLoaded: true });
  expect(host.querySelector('[data-subject-labels]')).not.toBeNull();
  await paint({ ...props.data, provenance: { ...loaded.provenance!, viewer: 'B' } });
  noPrivate('A');
  const { provenance: _missing, ...missing } = baseline();
  await paint(missing);
  noPrivate('A');
  await paint({ ...baseline(), entryAvailable: false, entry: null });
  expect(host.querySelector('[data-library-entry]')).toBeNull();
  expect(host.textContent).toContain('A private label');
  await paint({ ...baseline(), labels: null });
  expect(host.querySelector('[data-subject-labels]')).toBeNull();
  expect(host.querySelector('[data-library-entry]')).not.toBeNull();
  expect(host.querySelector('[data-add-to-collection]')).not.toBeNull();
  await paint(baseline());
  await openLabels();
  await openCollections();
  await act(async () => {
    client.setQueryData(['session'], { state: 'unknown', csrfToken: null });
  });
  noPrivate('A', false);
  expect(prefixes).toHaveLength(1);
  expect(entries).toHaveLength(0);
});

test('Quick status, prefix, collection and label results from A cannot replace B or create Undo', async () => {
  props = { ...props, presentation: 'book' };
  await paint(editable());
  await openCollections();
  await chooseSelect(selectTrigger(document), 'Finished reading');
  await privateStep();
  await openLabels();
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  expect(entries[0]!.data).toEqual({
    subjectId: subject.id,
    intent: 'entry',
    expectedReader: 'A',
    expectedCredential: 'csrf-A',
    action: 'save',
    state: 'completed',
    audience: 'private',
    revision: 7,
    incarnationId: id(10),
    idempotencyKey: expect.any(String),
  });
  expect(labels[0]!.data).toEqual({
    intent: 'unassign',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    revision: 9,
    idempotencyKey: id(30),
  });
  await observe('B');
  noPrivate('A');
  await paint(editable('B'));
  await openCollections();
  expect(pickers.map((request) => request.csrf)).toEqual(['csrf-A', 'csrf-B']);
  await chooseSelect(selectTrigger(document), 'Finished reading');
  expect(entries).toHaveLength(2);
  expect(entries[1]!.csrf).toBe('csrf-B');
  expect(entries[1]!.data).toMatchObject({ expectedReader: 'B', expectedCredential: 'csrf-B' });
  await act(async () => {
    entries[1]!.resolve({
      result: 'saved',
      entry: { subjectId: subject.id, state: 'completed', revision: 8, incarnationId: id(10) },
    });
  });
  expect(selectTrigger(document).textContent).toContain('Finished reading');
  const invalidation = spyOn(client, 'invalidateQueries');
  const routerInvalidation = spyOn(router, 'invalidate');
  await act(async () => {
    entries[0]!.resolve({
      result: 'conflict',
      entry: { subjectId: subject.id, state: 'planned', revision: 9, incarnationId: id(61) },
    });
    labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 });
    prefixes[0]!.resolve(page('A'));
    pickers[0]!.resolve({
      state: 'loaded',
      collections: [collection('A')],
      provenance: { viewer: 'A', csrfToken: 'csrf-A' },
    });
    await tick();
  });
  expect(window.document.body.textContent).not.toContain('A private');
  expect(host.textContent).not.toContain('B private label');
  await privateStep();
  expect(document.body.textContent).toContain('B private label');
  await privateStep();
  expect(selectTrigger(document).textContent).toContain('Finished reading');
  expect(invalidation).not.toHaveBeenCalled();
  expect(routerInvalidation).not.toHaveBeenCalled();
  expect(undos).toHaveLength(0);
  expect(restores).toHaveLength(0);
  expect(host.textContent).not.toContain(m.library_conflict());
  expect(host.textContent).not.toContain('A choice');
  expect(
    window.document.querySelector(`a[href="/en/collections/${id(50)}#find-subject-${subject.id}"]`),
  ).not.toBeNull();
  expect(window.document.querySelector('a[href="/en/@public-curator"]')?.textContent).toContain('Public curator');
  await observe('A', editable());
  await openCollections();
  await privateStep();
  expect(document.querySelector('[data-subject-label-retry]')).toBeNull();
  expect(document.querySelector('[data-subject-label-pending-origin]')?.textContent).toBe(
    m.library_subject_label_pending_origin(),
  );
  expect(labels).toHaveLength(1);
});

test('Management retries the exact removal and Undo across credential rotation and retires both on viewer replacement', async () => {
  props = { ...props, presentation: 'manage' };
  await act(async () => {
    client.setQueryData(['session'], { ...viewer(), csrfToken: null });
    admit(admitted);
  });
  await paint({ ...baseline(), csrfToken: null, provenance: { ...baseline().provenance!, csrfToken: null } });
  expect(button(m.library_entry_management_remove()).disabled).toBe(true);
  await observe('A', baseline());
  expect(entries).toHaveLength(0);
  await confirmRemoval();
  const original = entries[0]!.data;
  expect(original).toEqual({
    subjectId: subject.id,
    intent: 'entry',
    expectedReader: 'A',
    expectedCredential: 'csrf-A',
    action: 'clear',
    revision: 7,
    incarnationId: id(10),
    idempotencyKey: expect.any(String),
  });
  await act(async () => {
    entries[0]!.reject(new Error('Unknown outcome'));
  });
  await act(async () => {
    client.setQueryData(['session'], viewer('A', 'rotated'));
    admit(admitted);
  });
  await paint({ ...baseline(), csrfToken: 'rotated', provenance: { ...baseline().provenance!, csrfToken: 'rotated' } });
  await click(m.library_entry_removal_retry());
  expect(entries[1]!.data).toEqual(original);
  expect(entries[1]!.csrf).toBe('csrf-A');
  await act(async () => {
    entries[1]!.resolve({ result: 'cleared', entry: null, undo: { deletionId: id(60), revision: 11 } });
  });
  expect(undos).toHaveLength(1);
  await act(async () => {
    undos[0]!();
  });
  expect(restores[0]!.data).toEqual({
    subjectId: subject.id,
    deletionId: id(60),
    revision: 11,
    idempotencyKey: expect.any(String),
  });
  const originalRestore = restores[0]!.data;
  expect(originalRestore.idempotencyKey).not.toBe(original.idempotencyKey);
  await act(async () => {
    restores[0]!.reject(new Error('Lost restore acknowledgement'));
  });
  await act(async () => {
    client.setQueryData(['session'], viewer('A', 'renewed'));
    admit(admitted);
  });
  const recovered = {
    ...baseline(),
    csrfToken: 'renewed',
    provenance: { ...baseline().provenance!, csrfToken: 'renewed' },
  };
  await paint(recovered);
  await submit('form:has(input[name="deletionId"])');
  expect(restores[1]!.data).toEqual(originalRestore);
  expect(restores[1]!.csrf).toBe('rotated');
  await observe('B', baseline('B'));
  await act(async () => {
    undos[0]!();
    restores[1]!.resolve({ ok: false, reason: 'stale' });
  });
  expect(restores).toHaveLength(2);
  expect(host.querySelector('input[name="deletionId"]')).toBeNull();
  expect(host.textContent).toContain('B private state');
  expect(host.textContent).not.toContain(m.library_restore_stale());
});

test('Subject labels, picker and collection actions retire old continuations when a viewer returns', async () => {
  await act(async () => {
    client.setQueryData(['session'], viewer('A', 'rotated'));
    admit(admitted);
  });
  const a = { ...baseline(), csrfToken: 'rotated', provenance: { ...baseline().provenance!, csrfToken: 'rotated' } };
  await paint(a);
  await submit('[data-subject-label-remove]');
  await click(m.library_subject_label_review_remove());
  await act(async () => {
    labels[0]!.resolve({ ok: true, assignment: { id: id(20), revision: 9 }, restoreRevision: 12 });
    await tick();
  });
  const undoForm = host.querySelector<HTMLFormElement>('[data-label-undo]')!;
  const restoreLabel = () => undoForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await act(async () => {
    restoreLabel();
  });
  expect(labels[1]!.data).toEqual({
    intent: 'restore',
    subjectId: subject.id,
    labelId: id(21),
    assignmentId: id(20),
    revision: 12,
    idempotencyKey: expect.any(String),
  });
  await act(async () => {
    labels[1]!.resolve({ ok: true, assignment: { id: id(20), revision: 13 } });
  });
  expect(host.textContent).toContain('A private label');
  await openLabels();
  await labelName('New current label');
  await act(async () => {
    prefixes.at(-1)!.resolve({
      state: 'loaded',
      labels: [],
      next: null,
      provenance: { viewer: 'A', csrfToken: 'rotated', query: 'New current label' },
    });
  });
  await submit('[data-subject-label-picker]');
  expect(labels).toHaveLength(2);
  expect(button(m.library_subject_label_review_apply()).getAttribute('aria-description')).toBe(
    m.library_subject_label_review_proposed({ name: 'New current label' }),
  );
  await click(m.library_subject_label_review_apply());
  expect(labels[2]!.data).toEqual({
    intent: 'create-and-assign',
    subjectId: subject.id,
    name: 'New current label',
    createKey: id(31),
    idempotencyKey: id(32),
  });
  expect(labels[2]!.csrf).toBe('rotated');
  await act(async () => {
    labels[2]!.resolve({
      ok: true,
      assignment: { id: id(25), revision: 1 },
      label: { id: id(26), name: 'New current label', revision: 1 },
    });
  });
  expect(host.textContent).toContain('New current label');
  await openCollections();
  expect(pickers[0]!.csrf).toBe('rotated');
  await act(async () => {
    pickers[0]!.resolve({
      state: 'loaded',
      collections: [collection('A')],
      provenance: { viewer: 'A', csrfToken: 'rotated' },
    });
  });
  await act(async () =>
    window.document.querySelector<HTMLButtonElement>('[data-collection-rows] [aria-pressed]')!.click(),
  );
  await click(m.library_subject_add_private());
  expect(entries[0]!.data).toEqual({
    intent: 'member',
    expectedReader: 'A',
    expectedCredential: 'rotated',
    expectedVisibility: 'private',
    subjectId: subject.id,
    collectionId: id(41),
    idempotencyKey: expect.any(String),
  });
  await act(async () => {
    entries[0]!.resolve({ result: 'added' });
  });
  expect(window.document.body.textContent).toContain(m.library_subject_collection_added());
  await act(async () =>
    window.document.querySelector<HTMLButtonElement>('[data-collection-rows] [aria-pressed]')!.click(),
  );
  await click(m.library_subject_chooser_repeat());
  await openLabels();
  await act(async () => {
    prefixes
      .at(-1)!
      .resolve({ ...page('A', '', 'signed-page'), provenance: { viewer: 'A', csrfToken: 'rotated', query: '' } });
  });
  await act(async () => numberedPageButton(host.querySelector('[data-subject-label-picker]')!, 2).click());
  expect(pages[0]!.data).toEqual({ query: '', cursor: 'signed-page' });
  await act(async () => {
    // Both transitions are observed even though React can batch them into one render.
    client.setQueryData(['session'], viewer('B'));
    client.setQueryData(['session'], viewer('A', 'rotated'));
    admit(admitted);
  });
  noPrivate('A');
  await paint({ ...a, provenance: { ...a.provenance!, readId: crypto.randomUUID() } });
  const invalidation = spyOn(client, 'invalidateQueries');
  const routerInvalidation = spyOn(router, 'invalidate');
  const before = labels.length;
  await act(async () => {
    restoreLabel();
    entries[1]!.resolve({ result: 'added' });
    pages[0]!.resolve({
      ...page('A', '', null, 'signed-page'),
      labels: [{ id: id(22), name: 'Retired page choice', revision: 1 }],
    });
    await tick();
  });
  expect(labels).toHaveLength(before);
  expect(host.textContent).not.toContain('Retired page choice');
  expect(host.textContent).not.toContain(m.library_subject_collection_added());
  expect(invalidation).not.toHaveBeenCalled();
  expect(routerInvalidation).not.toHaveBeenCalled();
});

test('The mounted leaf partitions admission and return-address ABA reads and requires fresh same-reader acceptance', async () => {
  const reads: ReturnType<typeof deferred<SubjectLibrarySlotData>>[] = [];
  const source = queries.subjectLibraryQuery;
  spyOn(queries, 'subjectLibraryQuery').mockImplementation((...args) => ({
    ...source(...args),
    queryFn: () => {
      const pending = deferred<SubjectLibrarySlotData>();
      reads.push(pending);
      return pending.promise;
    },
  }));
  leaf = true;
  await paint();
  expect(reads).toHaveLength(1);
  await act(async () => {
    reads[0]!.resolve(baseline());
    await tick();
  });
  await expectPrivateLabel();
  await act(async () => {
    admit(admitted.filter((gate) => gate !== 'personal_library'));
    admit(admitted);
    await tick();
  });
  expect(host.textContent).not.toContain('A private state');
  await expectPrivateLabel();
  expect(reads).toHaveLength(2);
  await act(async () => {
    reads[1]!.resolve(baseline());
    await tick();
  });
  expect(host.textContent).toContain('A private state');
  const address = `${canonical}/credits?node=cast&cursor=next`;
  await act(async () => {
    await router.navigate({ href: address });
    await tick();
  });
  expect(reads).toHaveLength(3);
  await act(async () => {
    await router.navigate({ href: canonical });
    await tick();
  });
  expect(reads).toHaveLength(4);
  expect(host.textContent).not.toContain('A private state');
  await act(async () => {
    reads[3]!.resolve(baseline());
    await tick();
  });
  await expectPrivateLabel();
  await act(async () => {
    reads[2]!.resolve({
      ...baseline(),
      entryStateLabel: 'Retired address state',
      labels: [{ id: id(23), labelId: id(24), revision: 1, name: 'Retired address label' }],
    });
    await tick();
  });
  expect(document.body.textContent).not.toContain('Retired address');
  await expectPrivateLabel();
});

test('Subject label input explains native failures locally and preserves valid raw drafts through Create', async () => {
  await paint();
  await openLabels();
  await act(async () => prefixes[0]!.resolve(page('A', '', 'old-cursor')));
  const input = host.querySelector<HTMLInputElement>('input[name="name"]')!;
  const feedback = () =>
    input
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => window.document.getElementById(id)?.textContent)
      .join(' ');
  for (const [raw, reason] of [
    ['📚'.repeat(101), m.library_subject_label_input_too_long()],
    ['A\u0000B', m.library_subject_label_input_controls()],
    ['A\ud800', m.library_subject_label_input_surrogates()],
    ['\udc00B', m.library_subject_label_input_surrogates()],
    [`A${' '.repeat(999)}B`, m.library_subject_label_input_transport()],
  ]) {
    await labelName(raw!);
    expect(input.value).toBe(raw);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector('[data-subject-label-picker] ul')).toBeNull();
    expect(feedback()).toContain(reason!);
    expect(feedback()).toContain(m.library_subject_label_input_hint());
    await submit('[data-subject-label-picker]');
    expect(prefixes).toHaveLength(1);
    expect(labels).toHaveLength(0);
    expect(host.textContent).not.toContain(m.library_subject_label_unavailable());
  }
  for (const raw of ['📚'.repeat(100), `  ${'e\u0301'.repeat(100)}  `, `A${'\u2003'.repeat(300)}B`]) {
    const count = prefixes.length;
    await labelName(raw);
    expect(prefixes).toHaveLength(count + 1);
    expect(prefixes.at(-1)!.data).toEqual({ query: raw });
    expect(input.value).toBe(raw);
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
    expect(input.hasAttribute('maxlength')).toBe(false);
    await act(async () => prefixes.at(-1)!.resolve({ ...page('A', raw), labels: [] }));
  }
  await click(m.library_subject_label_create({ name: 'A B' }));
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain(input.value);
  await click(m.library_subject_label_review_edit());
  expect(host.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe(input.value);
  expect(window.document.activeElement).toBe(host.querySelector('input[name="name"]'));
  await submit('[data-subject-label-picker]');
  await click(m.library_subject_label_review_apply());
  expect(labels[0]!.data).toMatchObject({ intent: 'create-and-assign', name: input.value });
});

test('Correcting invalid Subject label input settles one search and fences earlier completions, including the same prefix', async () => {
  await paint();
  await openLabels();
  await labelName('Recovered');
  const old = prefixes.at(-1)!;
  await labelName('x'.repeat(101));
  expect(host.querySelector('[data-subject-label-picker] ul')).toBeNull();
  await labelName('Recovered');
  expect(prefixes).toHaveLength(3);
  await act(async () =>
    prefixes.at(-1)!.resolve({ ...page('A', 'Recovered'), labels: [{ id: id(22), name: 'Recovered', revision: 1 }] }),
  );
  await act(async () => old.resolve(page('A', 'Recovered', 'old-cursor')));
  expect(host.textContent).not.toContain('A choice');
  expect(host.querySelector('[data-subject-label-picker] nav [data-page-direction=next]')).toBeNull();
  await submit('[data-subject-label-picker]');
  expect(labels).toHaveLength(0);
  expect(host.querySelector('[data-subject-label-review]')?.textContent).toContain('Recovered');
  await click(m.library_subject_label_review_apply());
  expect(labels[0]!.data).toMatchObject({ intent: 'capture-assign', labelId: id(22) });
});

test('an uncertain applied review stays separate from new choices and retries its original create request', async () => {
  await paint();
  await openLabels();
  await labelName('Original reviewed name');
  await act(async () => prefixes.at(-1)!.resolve({ ...page('A', 'Original reviewed name'), labels: [] }));
  await submit('[data-subject-label-picker]');
  expect(labels).toHaveLength(0);
  await click(m.library_subject_label_review_apply());
  const original = labels[0]!.data;
  expect(original).toMatchObject({ intent: 'create-and-assign', name: 'Original reviewed name' });
  await act(async () => labels[0]!.reject(new Error('Unknown Label outcome')));
  expect(host.querySelector('[data-subject-label-review]')).toBeNull();
  expect(host.querySelector('[data-subject-label-picker]')).toBeNull();
  const stale = button(m.library_subject_label_retry_original());
  await act(async () => {
    client.setQueryData(['session'], viewer('A', 'rotated'));
    admit(admitted);
  });
  await act(async () => {
    await tick();
  });
  expect(labels).toHaveLength(1);
  await paint({ ...baseline(), csrfToken: 'rotated', provenance: { ...baseline().provenance!, csrfToken: 'rotated' } });
  await act(async () => stale.click());
  expect(labels).toHaveLength(1);
  await click(m.library_subject_label_retry_original());
  expect(labels[1]!.data).toEqual(original);
  expect(labels[1]!.csrf).toBe('csrf-A');
  await act(async () =>
    labels[1]!.resolve({
      ok: true,
      assignment: { id: id(25), revision: 1 },
      label: { id: id(26), name: 'Original reviewed name', revision: 1 },
    }),
  );
});

test('Empty normalized Subject prefixes list labels with null CSRF; empty creation has field feedback and reads never admit writes', async () => {
  await act(async () => {
    client.setQueryData(['session'], { ...viewer(), csrfToken: null });
    admit(admitted);
  });
  await paint({ ...baseline(), csrfToken: null, provenance: { ...baseline().provenance!, csrfToken: null } });
  await openLabels();
  await labelName(' \t\u2003 ');
  expect(prefixes).toHaveLength(2);
  await act(async () =>
    prefixes
      .at(-1)!
      .resolve({ ...page('A', ' \t\u2003 '), provenance: { viewer: 'A', csrfToken: null, query: ' \t\u2003 ' } }),
  );
  expect(button('A choice').disabled).toBe(true);
  await submit('[data-subject-label-picker]');
  const input = host.querySelector<HTMLInputElement>('input[name="name"]')!;
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(window.document.getElementById(input.getAttribute('aria-errormessage')!)?.textContent).toBe(
    m.library_subject_label_input_empty(),
  );
  expect(labels).toHaveLength(0);
});

test('A tokenless reader sees current native slot facts and can retry reads; token arrival never submits commands', async () => {
  const reads: ReturnType<typeof deferred<SubjectLibrarySlotData>>[] = [];
  const source = queries.subjectLibraryQuery;
  spyOn(queries, 'subjectLibraryQuery').mockImplementation((...args) => ({
    ...source(...args),
    queryFn: () => {
      const read = deferred<SubjectLibrarySlotData>();
      reads.push(read);
      return read.promise;
    },
  }));
  leaf = true;
  await act(async () => {
    client.setQueryData(['session'], { ...viewer(), csrfToken: null });
    admit(admitted);
  });
  await paint();
  await act(async () => reads.at(-1)!.reject(new Error('read unavailable')));
  await click(m.library_subject_reload());
  const data = {
    ...editable(),
    csrfToken: null,
    provenance: { ...baseline().provenance!, csrfToken: null },
    result: 'conflict' as const,
    collectionsLoaded: true,
    collections: [collection('A')],
  };
  await act(async () => reads.at(-1)!.resolve(data));
  expect(host.textContent).toContain('A private state');
  expect(host.textContent).not.toContain('A private label');
  expect(host.textContent).toContain(m.library_conflict());
  await openCollections();
  expect(selectTrigger(document).disabled).toBe(true);
  await privateStep();
  expect(document.body.textContent).toContain('A private label');
  await submit('[data-subject-label-remove]');
  await privateStep();
  expect(window.document.querySelector<HTMLButtonElement>('[data-collection-rows] [aria-pressed]')!.disabled).toBe(
    true,
  );
  expect(entries).toHaveLength(0);
  expect(labels).toHaveLength(0);
  await act(async () => {
    client.setQueryData(['session'], viewer('A', 'arrived'));
    admit(admitted);
  });
  await act(async () =>
    reads.at(-1)!.resolve({
      ...data,
      csrfToken: 'arrived',
      provenance: { ...data.provenance!, csrfToken: 'arrived', readId: crypto.randomUUID() },
    }),
  );
  expect(entries).toHaveLength(0);
  expect(labels).toHaveLength(0);
  if (!host.querySelector('[data-subject-label-access][aria-expanded="true"]')) await openCollections();
  await chooseSelect(selectTrigger(document), 'Finished reading');
  expect(entries[0]!.csrf).toBe('arrived');
  expect(entries[0]!.data).toMatchObject({ expectedReader: 'A', expectedCredential: 'arrived' });
  await act(async () => entries[0]!.reject(new Error('write unknown')));
  await act(async () => {
    client.setQueryData(['session'], { ...viewer(), csrfToken: null });
    admit(admitted);
  });
  await act(async () =>
    reads.at(-1)!.resolve({ ...data, provenance: { ...data.provenance!, readId: crypto.randomUUID() } }),
  );
  const stale = button(m.library_entry_review_retry());
  await click(m.library_entry_review_retry());
  expect(entries[1]!.csrf).toBe('arrived');
  expect(entries[1]!.data).toEqual(entries[0]!.data);
  await act(async () => client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null }));
  await act(async () => stale.click());
  expect(entries).toHaveLength(2);
  noPrivate('A', false);
});
