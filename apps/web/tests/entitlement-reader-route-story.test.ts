import { afterAll, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, type ReactNode } from 'react';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://rezics.test/en' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  scrollTo: window.scrollTo.bind(window),
  HTMLElement: window.HTMLElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const originalFetch = globalThis.fetch;
// Match the recorded origin injected by Storybook's Vite config.
const { storyKernelOrigin } = await import('../.storybook/kernel-origin');
const priorOrigin = process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = storyKernelOrigin;
const workers = await import('../.storybook/cloudflare-workers');
const start = await import('../.storybook/react-start');
mock.module('cloudflare:workers', () => workers);
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const admissions = await import('../src/kernel/fake-admissions');
const { ReaderUnavailable } = await import('../src/stories/commerce/entitlements/access-details.stories');
const { setLocale, getLocale } = await import('../src/paraglide/runtime.js');
const { createRoot } = await import('react-dom/client');

afterAll(async () => {
  globalThis.fetch = originalFetch;
  if (priorOrigin === undefined) delete process.env.REZICS_STORYBOOK_KERNEL_ORIGIN;
  else process.env.REZICS_STORYBOOK_KERNEL_ORIGIN = priorOrigin;
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('ReaderUnavailable follows the localized entitlement link into the actual edition route', async () => {
  const oldLocale = getLocale();
  setLocale('en', { reload: false });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const context = {} as never;
  if (typeof ReaderUnavailable.beforeEach !== 'function') throw new Error('Missing edition refusal fixture');
  const cleanup = await ReaderUnavailable.beforeEach(context);
  // Direct story mounts skip the preview decorator. Exercise the real viewer check with only its purchase grant.
  const previousAdmissions = admissions.fakeAdmitted;
  admissions.setFakeAdmitted(['purchases']);
  try {
    const element = ReaderUnavailable.render?.({} as never, context);
    if (!element || !ReaderUnavailable.play) throw new Error('ReaderUnavailable must mount and exercise its PageStory');
    await act(async () => root.render(element as ReactNode));
    // A play step can wait for the next route commit. Flush asynchronous router
    // work between steps instead of holding one React batch across the navigation.
    let complete = false;
    const interaction = Promise.resolve(ReaderUnavailable.play({ canvasElement: host } as never)).finally(() => {
      complete = true;
    });
    while (!complete) {
      await act(async () => {
        await Promise.race([interaction, new Promise<void>((resolve) => setTimeout(resolve, 0))]);
      });
    }
    await interaction;
  } finally {
    admissions.setFakeAdmitted(previousAdmissions);
    await cleanup?.();
    await act(async () => root.unmount());
    host.remove();
    setLocale(oldLocale, { reload: false });
  }
});
