import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, StrictMode } from 'react';
import type { SetupCommand, SetupFailure, SetupResult, SetupSnapshot } from '../src/community/realm-setup';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/realms/new' });
const globals = {
  window,
  scrollTo: window.scrollTo.bind(window),
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  matchMedia: window.matchMedia.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const start = await import('../.storybook/react-start');
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const session = { state: 'signed-in' as const, subject: id(1), csrfToken: 'session-token' };
const reader = { kind: 'session' as const, subject: session.subject };
const realm = {
  id: id(2),
  title: 'Evening readers',
  address: 'evening',
  head: id(3),
  summary: 'Books we read aloud',
  contextId: null,
  visibility: 'protected' as const,
  governanceReadOnly: false,
};
const existing: SetupSnapshot = { kind: 'ready', realm, permitted: { address: true, settings: true }, reader };
const unavailable: SetupFailure = { kind: 'failure', reason: 'unavailable', status: 503, reader };
const context = {
  id: id(4),
  labels: { en: 'Reading together' },
  kind: 'community',
  state: 'active',
  deletedAt: null,
  purgeAfter: null,
};
const commands: { data: SetupCommand; headers?: Record<string, string>; result: PromiseWithResolvers<SetupResult> }[] =
  [];
const reads: { realmId?: string; result: PromiseWithResolvers<SetupSnapshot | SetupFailure> }[] = [];
const searches: { query: string; cursor?: string }[] = [];
const choices: string[] = [];
let directoryRead = Promise.withResolvers<void>();

mock.module('../src/community/realm-actions', () => ({
  changeRealmSetup(input: { data: SetupCommand; headers?: Record<string, string> }) {
    const result = Promise.withResolvers<SetupResult>();
    commands.push({ ...input, result });
    return result.promise;
  },
  readRealmSetup({ data }: { data: { realmId?: string } }) {
    const result = Promise.withResolvers<SetupSnapshot | SetupFailure>();
    reads.push({ ...data, result });
    return result.promise;
  },
  async searchRealmSetupContexts({ data }: { data: { query: string; cursor?: string } }) {
    searches.push(data);
    directoryRead.resolve();
    return data.cursor === undefined ? { contexts: [context], next: '', reader } : { kind: 'unavailable', reader };
  },
  async resolveRealmSetupChoice({ data }: { data: { id: string } }) {
    choices.push(data.id);
    return { id: data.id, label: context.labels.en, reader };
  },
}));

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { sessionQuery } = await import('../src/session/query');
const { RealmSetupPage } = await import('../src/community/realm-setup-page');
const { captureRealmSetupInitialAdmission } = await import('../src/community/realm-setup-lifetime');
const { emptySetup } = await import('../src/community/realm-setup-form');
const { m } = await import('../src/paraglide/messages.js');
const host = document.body.appendChild(document.createElement('main'));
const dialog = () => document.querySelector('[role="alertdialog"]');
let close: (() => Promise<void>) | undefined;

async function step(action: () => void) {
  await act(async () => {
    action();
    await new Promise((done) => setTimeout(done, 0));
  });
}

async function mount(
  snapshot: SetupSnapshot | SetupFailure = { ...emptySetup, reader },
  admissionSource: 'local' | 'replaced' | 'transferred' = 'local',
) {
  const initial = structuredClone(snapshot);
  const realmId = initial.kind === 'ready' ? initial.realm?.id : undefined;
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session);
  const originalClient = admissionSource === 'transferred' ? new QueryClient() : client;
  if (originalClient !== client) originalClient.setQueryData(sessionQuery.queryKey, session);
  const admission = captureRealmSetupInitialAdmission(originalClient);
  if (admissionSource === 'replaced') client.setQueryData(sessionQuery.queryKey, { ...session });
  const wire = admissionSource === 'transferred' ? JSON.parse(JSON.stringify(admission)) : admission;
  const destination = Promise.withResolvers<void>();
  const route = createRootRoute({ component: Outlet });
  const setup = createRoute({
    getParentRoute: () => route,
    path: '/realms/new',
    component: () => <RealmSetupPage initial={initial} admission={wire} realmId={realmId} />,
  });
  const away = createRoute({ getParentRoute: () => route, path: '/destination', loader: () => destination.promise });
  const router = createRouter({
    routeTree: route.addChildren([setup, away]),
    history: createMemoryHistory({ initialEntries: ['/realms/new'] }),
  });
  await router.load();
  const root = createRoot(host);
  close = async () => {
    await step(() => {
      destination.resolve();
      root.unmount();
    });
    if (originalClient !== client) originalClient.clear();
    client.clear();
  };
  await step(() =>
    root.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
  return {
    replace: () => step(() => client.setQueryData(sessionQuery.queryKey, { ...session })),
    depart: () => step(() => void router.navigate({ href: '/destination' })),
  };
}

function click(label: string) {
  const button = [...document.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
  expect(button, host.textContent).toBeDefined();
  return step(() => {
    button!.focus();
    button!.click();
  });
}

function editTitle(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[required]')!;
  return step(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

afterEach(async () => {
  await close?.();
  close = undefined;
  reads.length = commands.length = searches.length = choices.length = 0;
  directoryRead = Promise.withResolvers<void>();
});
afterAll(() => {
  mock.restore();
  host.remove();
  window.happyDOM.abort();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('a social Realm can be created directly, with exact uncertain retry and no catalogue reads', async () => {
  await mount();
  await editTitle(realm.title);
  await click(m.realm_setup_create_realm());
  const first = commands[0]!;
  expect(first.headers?.['X-CSRF-Token']).toBe(session.csrfToken);
  expect(first.data).toMatchObject({ step: 'realm', title: realm.title, visibility: 'public' });
  expect(first.data).not.toHaveProperty('contextId');
  await step(() => first.result.resolve(unavailable));
  await click(m.realm_setup_retry());
  expect(commands[1]!.data).toEqual(first.data);
  await step(() => commands[1]!.result.resolve({ kind: 'realm', realm: { ...realm, visibility: 'public' } }));
  expect(document.activeElement?.textContent).toBe(realm.title);
  expect(host.querySelector(`a[href$="/realms/${realm.id}"]`)).not.toBeNull();
  expect(host.querySelector('form')).toBeNull();
  expect([reads, searches, choices]).toEqual([[], [], []]);
});

test('a transferred setup snapshot requires the same reader and the refreshed Realm must match its target', async () => {
  await mount({ ...existing, reader: { kind: 'session', subject: id(99) } }, 'transferred');
  expect(host.querySelector('form')).toBeNull();
  await close!();
  await mount({ ...existing, realm: { ...realm, governanceReadOnly: true } }, 'transferred');
  expect(host.textContent).toContain(m.realm_claim_orphaned());
  expect(host.querySelector('form')).toBeNull();
  await click(m.realm_setup_refresh());
  await step(() => reads[0]!.result.resolve({ ...existing, realm: { ...realm, id: id(7) } }));
  expect(host.querySelector('form')).toBeNull();
  await click(m.realm_setup_refresh());
  await step(() => reads[1]!.result.resolve(existing));
  expect(host.querySelector<HTMLInputElement>('input[required]')?.value).toBe(realm.title);
  expect(commands).toHaveLength(0);
});

test('a conflicting save retains edited fields but takes its authority and unchanged values from a fresh read', async () => {
  await mount(existing);
  const title = 'Weekend readers';
  await editTitle(title);
  await click(m.realm_setup_save_settings());
  await step(() => commands[0]!.result.resolve({ kind: 'failure', reason: 'conflict', status: 409 }));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(m.realm_setup_conflict());
  expect(reads).toHaveLength(0);
  await click(m.realm_setup_refresh());
  expect(reads[0]!.realmId).toBe(realm.id);
  const newer = { ...realm, head: id(8), summary: 'A change by the other organizer' };
  await step(() => reads[0]!.result.resolve({ ...existing, realm: newer }));
  expect(host.querySelector('textarea')?.value).toBe(newer.summary);
  await click(m.realm_setup_save_settings());
  expect(commands[1]!.data).toMatchObject({ title, realmId: realm.id, head: newer.head });
  expect(commands[1]!.data).not.toHaveProperty('summary');
  await step(() => commands[1]!.result.resolve({ kind: 'failure', reason: 'denied', status: 403 }));
  await click(m.realm_setup_refresh());
  await step(() => reads[1]!.result.resolve({ ...existing, permitted: { address: false, settings: false } }));
  expect(host.querySelector('form')).toBeNull();
});

test('keyboard Context retry reuses the exact cursor and restart keeps the verified selection', async () => {
  await mount();
  await editTitle(realm.title);
  await step(() => host.querySelector<HTMLElement>('form summary')!.click());
  await step(() => host.querySelector<HTMLInputElement>('input[type="search"]')!.focus());
  await act(async () => directoryRead.promise);
  await step(() => host.querySelector<HTMLButtonElement>('form ul button')!.click());
  expect(choices).toEqual([context.id]);
  // Choosing retires the suggestion page. Reopen the directory with the verified choice still present.
  directoryRead = Promise.withResolvers<void>();
  await step(() => host.querySelector<HTMLInputElement>('input[type="search"]')!.focus());
  await act(async () => directoryRead.promise);
  for (const action of [m.setup_context_next(), m.realm_setup_retry(), m.setup_context_restart()]) {
    await click(action);
    expect(document.activeElement?.getAttribute('aria-label')).toBe(m.setup_context_results_label());
  }
  expect(searches.map(({ cursor }) => cursor)).toEqual([undefined, undefined, '', '', undefined]);
  await click(m.realm_setup_create_realm());
  expect(commands[0]!.data).toMatchObject({ step: 'realm', title: realm.title, contextId: context.id });
});

test('same-reader replacement revokes pending commands and rejects an old setup snapshot before mount', async () => {
  const visit = await mount(existing);
  await editTitle('Private draft');
  await click(m.realm_setup_save_settings());
  await visit.replace();
  await step(() => commands[0]!.result.resolve({ kind: 'realm', realm: { ...realm, title: 'Late response' } }));
  expect(host.querySelector('form')).toBeNull();
  expect(host.textContent).not.toContain('Late response');
  expect(host.textContent).not.toContain(realm.title);
  await close!();
  await mount(existing, 'replaced');
  expect(host.querySelector('form')).toBeNull();
  expect(commands).toHaveLength(1);
});

test('Stay retains a pending creation, Leave retires its result before the destination finishes loading', async () => {
  const visit = await mount();
  await editTitle(realm.title);
  await visit.depart();
  expect(dialog()?.textContent).toContain(m.realm_setup_leave_unsaved());
  await click(m.thread_authoring_stay());
  await click(m.realm_setup_create_realm());
  expect(commands[0]!.data).toMatchObject({ title: realm.title });
  await visit.depart();
  expect(dialog()?.textContent).toContain(m.realm_setup_leave_pending());
  await click(m.thread_authoring_leave());
  await step(() => commands[0]!.result.resolve({ kind: 'realm', realm }));
  expect(host.querySelector(`a[href$="/realms/${realm.id}"]`)).toBeNull();
});
