import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { SetupResult, SetupSnapshot } from '../src/community/realm-setup';
import type { SetupTransport } from '../src/community/realm-setup-form';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/realms/new' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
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
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { RealmSetupForm } = await import('../src/community/realm-setup-form');
const { RealmSetupCallerLifetimeContext, standaloneRealmSetupLifetime } =
  await import('../src/community/realm-setup-lifetime');
const { m } = await import('../src/paraglide/messages.js');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realm = {
  id: id(1),
  head: id(2),
  title: 'Reading circle',
  address: 'reading-circle',
  summary: '',
  visibility: 'public' as const,
  governanceReadOnly: false,
  contextId: null,
};
const initial: SetupSnapshot = { kind: 'ready', realm, permitted: { settings: true, address: false } };
const context = { id: id(3), label: 'Books and essays' };
const host = document.body.appendChild(document.createElement('main'));
let root: ReturnType<typeof createRoot> | undefined;

async function step(action: () => void) {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function control(name: string) {
  const button = [...host.querySelectorAll<HTMLElement>('button, summary')].find(
    (element) => element.textContent?.trim() === name,
  );
  if (!button) throw new Error(`Missing setup action ${name}`);
  return button;
}

async function mount() {
  const caller = standaloneRealmSetupLifetime();
  const request = Promise.withResolvers<SetupResult>();
  const command = mock<SetupTransport['command']>(() => request.promise);
  const transport: SetupTransport = { command, read: async () => initial, choice: async () => context };
  const route = createRootRoute({
    component: () => (
      <RealmSetupCallerLifetimeContext.Provider value={caller}>
        <RealmSetupForm initial={initial} transport={transport} />
      </RealmSetupCallerLifetimeContext.Provider>
    ),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  root = createRoot(host);
  await step(() => root!.render(<RouterProvider router={router} />));
  const summary = control(m.setup_context_optional());
  await step(() => summary.click());
  const reference = host.querySelector<HTMLInputElement>('input[dir="ltr"]')!;
  await step(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(reference, context.id);
    reference.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await step(() => control(m.realm_setup_resolve()).click());
  expect(host.textContent).toContain(context.label);
  return { caller, request, command, summary };
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
});

for (const keyboard of [true, false]) {
  test(`discarding a catalogue selection by ${keyboard ? 'keyboard' : 'pointer'} preserves focus intent`, async () => {
    const { summary, command } = await mount();
    const discard = control(m.setup_context_discard());
    await step(() => {
      discard.focus();
      discard.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: keyboard ? 0 : 1 }));
    });
    expect(document.activeElement === summary).toBe(keyboard);
    expect(host.textContent).not.toContain(context.label);
    expect(command).not.toHaveBeenCalled();
  });
}

for (const retired of [false, true]) {
  test(retired ? 'a retired save cannot move focus or restore settings' : 'a saved catalogue takes focus', async () => {
    const { caller, request, command } = await mount();
    const catalogue = () => host.querySelector<HTMLAnchorElement>('a[href*="view=catalogue"]');
    await step(() => control(m.realm_setup_save_settings()).click());
    expect(command.mock.calls[0]?.[0]).toMatchObject({ step: 'settings', realmId: realm.id, contextId: context.id });
    expect(catalogue()).toBeNull();
    if (retired) await step(() => caller.retire());
    await step(() => request.resolve({ kind: 'realm', realm: { ...realm, head: id(4), contextId: context.id } }));
    if (retired) {
      expect(catalogue()).toBeNull();
      expect(host.querySelector('form')).toBeNull();
    } else {
      expect(catalogue()?.getAttribute('href')).toBe(`/realms/${realm.id}?view=catalogue`);
      expect(document.activeElement).toBe(catalogue());
    }
  });
}

afterAll(async () => {
  mock.restore();
  host.remove();
  window.happyDOM.abort();
  for (const [key, descriptor] of previous)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
});
