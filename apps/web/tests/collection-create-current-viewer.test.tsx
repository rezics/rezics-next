import { chooseSelect, selectTrigger, selectValue } from './support/select';
import { afterAll, describe, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, StrictMode, useState, type ReactNode } from 'react';
import * as start from '../.storybook/react-start';
import type { CollectionWriteResult, readNewCollection } from '../src/library/collection-edit';

// Mounted deferred-result regressions for integration; execution belongs to the verifier.
// Controlled BFF responses establish neither native authority/receipt nor browser/visual proof.
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
afterAll(() => mock.restore());

type Viewer = {
  state: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  subject?: string | null;
  csrfToken: string | null;
};
type Loaded = Awaited<ReturnType<typeof readNewCollection>>;
const viewer = (subject = 'viewer-one', csrfToken = 'csrf-one'): Viewer => ({ state: 'signed-in', subject, csrfToken });
const loader = (): Loaded => ({
  idempotencyKey: crypto.randomUUID(),
  types: [
    { id: 'book', label: 'Book' },
    { id: 'game', label: 'Game' },
  ],
});
const success: CollectionWriteResult = { ok: true, id: 'returned-collection' };
const staleResults: (CollectionWriteResult | Error)[] = [
  success,
  { ok: false, reason: 'invalid' },
  { ok: false, reason: 'unavailable' },
  new Error('The dispatched create may have committed'),
];
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function mountForm(hydrate = false) {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/collections/new' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    scrollTo: window.scrollTo.bind(window),
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    HTMLFormElement: window.HTMLFormElement,
    HTMLButtonElement: window.HTMLButtonElement,
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
    Event: window.Event,
    FocusEvent: window.FocusEvent,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    PointerEvent: window.PointerEvent,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot, hydrateRoot } = await import('react-dom/client');
  const { renderToString } = await import('react-dom/server');
  const { createRouter, createRootRoute, createRoute, createMemoryHistory, RouterProvider, Outlet } =
    await import('@tanstack/react-router');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const edits = await import('../src/library/collection-edit');
  const { Route } = await import('../src/routes/collections/new');
  const { NewCollectionForm } = await import('../src/library/new-collection-form');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale } = await import('../src/paraglide/runtime.js');
  let loaded = loader();
  const read = spyOn(Route, 'useLoaderData').mockImplementation(() => loaded);
  const Page = Route.options.component!;
  const calls: {
    sender: unknown;
    data: Parameters<typeof edits.createCollection>[0]['data'];
    headers: [string, string][];
    csrf: string | null;
    work: ReturnType<typeof deferred<CollectionWriteResult>>;
  }[] = [];
  const record = (sender: unknown, input: Parameters<typeof edits.createCollection>[0]) => {
    const work = deferred<CollectionWriteResult>();
    const headers = new Headers(input.headers);
    calls.push({
      sender,
      data: structuredClone(input.data),
      headers: [...headers.entries()],
      csrf: headers.get('X-CSRF-Token'),
      work,
    });
    return work.promise;
  };
  const transport = spyOn(edits, 'createCollection');
  transport.mockImplementation((input) => record(transport, input));
  const createSender = (): typeof edits.createCollection => {
    let sender!: typeof edits.createCollection;
    sender = (input) => record(sender, input);
    return sender;
  };
  const unload = () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const navigation: string[] = [];
  const navigationBlocked: boolean[] = [];
  const navigate = spyOn(window.location, 'assign').mockImplementation((url) => {
    navigationBlocked.push(unload());
    navigation.push(String(url));
  });
  const host = document.createElement('div');
  document.body.append(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const lifetime = viewerExposureLifetime(client);
  const release = lifetime.subscribe(() => {});
  let root: ReturnType<typeof createRoot> | undefined;
  let content: ReactNode = null;
  let refreshScreen = () => {};
  function Screen() {
    const [, refresh] = useState(0);
    refreshScreen = () => refresh((value) => value + 1);
    return content;
  }
  const rootRoute = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: '/en/collections/new', component: Screen }),
      createRoute({ getParentRoute: () => rootRoute, path: '/away', component: () => 'Away' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/away', '/en/collections/new'], initialIndex: 1 }),
  });
  let serverHtml = '';
  const hydrationErrors: unknown[] = [];
  const render = async ({
    session = viewer(),
    admitted = true,
    page = loaded,
    visible = true,
    sender,
  }: {
    session?: Viewer;
    admitted?: boolean;
    page?: Loaded;
    visible?: boolean;
    sender?: typeof edits.createCollection;
  } = {}) => {
    loaded = page;
    await act(async () => {
      client.setQueryData(['session'], session);
      const current = lifetime.getSnapshot();
      if (current.state === 'signed-in')
        client.setQueryData(viewerExposureQuery(current.observation).queryKey, {
          subject: current.observation.subject,
          admitted: admitted ? ['collections'] : [],
        });
      // Public admission alone must never authorize an imperative create.
      client.setQueryData(['exposure', 'anonymous'], ['collections']);
      content = visible ? (
        sender ? (
          <NewCollectionForm csrfToken={session.csrfToken ?? ''} types={loaded.types} sender={sender} />
        ) : (
          <Page />
        )
      ) : null;
      const tree = (
        <StrictMode>
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </StrictMode>
      );
      if (!root) await router.load();
      else refreshScreen();
      if (!root && hydrate) {
        serverHtml = renderToString(tree);
        host.innerHTML = serverHtml;
        root = hydrateRoot(host, tree, { onRecoverableError: (error) => hydrationErrors.push(error) });
      } else {
        root ??= createRoot(host);
        root.render(tree);
      }
    });
  };
  const form = () => host.querySelector<HTMLFormElement>('form')!;
  const title = () => host.querySelector<HTMLInputElement>('input[name="title"]')!;
  const description = () => host.querySelector<HTMLTextAreaElement>('textarea[name="description"]')!;
  const kind = () => selectTrigger(host.querySelector('[data-collection-presentation-fields]')!);
  const edit = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const key = () => host.querySelector<HTMLInputElement>('input[name="idempotencyKey"]')!.value;
  const action = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const locked = () => form().querySelector('fieldset')!.disabled;
  const fill = async (value = 'Private title', visibility = 'private', presentationKind = 'book') => {
    await act(async () => {
      edit(title(), value);
      edit(description(), `${value} description`);
      host.querySelector<HTMLElement>(`#collection-visibility-${visibility}`)!.click();
      const settings = host.querySelector<HTMLDetailsElement>('[data-collection-presentation-settings]')!;
      if (!settings.open) settings.querySelector('summary')!.click();
    });
    const option = loaded.types?.find((type) => type.id === presentationKind);
    if (!option) throw new Error('Missing presentation choice');
    await chooseSelect(kind(), option.label);
  };
  const submit = async (twice = false) => {
    await act(async () => {
      const current = form();
      current.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      if (twice) current.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  const settle = async (index: number, result: CollectionWriteResult | Error) => {
    await act(async () => {
      if (result instanceof Error) calls[index]!.work.reject(result);
      else calls[index]!.work.resolve(result);
    });
  };
  return {
    host,
    m,
    calls,
    createSender,
    navigation,
    navigationBlocked,
    router,
    unload,
    hydrationErrors,
    render,
    form,
    title,
    description,
    edit,
    kind,
    key,
    action,
    locked,
    fill,
    submit,
    settle,
    get serverHtml() {
      return serverHtml;
    },
    dialog: () => document.querySelector('[role="alertdialog"]'),
    async choose(leave: boolean) {
      await act(async () => {
        const label = leave
          ? m.library_collection_draft_navigation_leave()
          : m.library_collection_draft_navigation_stay();
        [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')]
          .find((button) => button.textContent === label)!
          .click();
      });
    },
    async depart(href?: string) {
      await act(async () => {
        if (href) {
          const anchor = document.createElement('a');
          anchor.href = href;
          host.append(anchor);
          anchor.click();
          anchor.remove();
        } else void router.navigate({ href: '/away' });
      });
    },
    href: (id: string) => `/${getLocale()}/collections/${encodeURIComponent(id)}`,
    async dispose() {
      if (root) await act(async () => root!.unmount());
      router.history.destroy();
      release();
      client.clear();
      read.mockRestore();
      transport.mockRestore();
      navigate.mockRestore();
      host.remove();
      await window.happyDOM.close();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}
async function withForm(run: (page: Awaited<ReturnType<typeof mountForm>>) => Promise<void>, hydrate = false) {
  const page = await mountForm(hydrate);
  try {
    await run(page);
  } finally {
    await page.dispose();
  }
}

describe('Curated Collection creation preserves exact uncertain intent and isolates observed current viewer lifetimes', () => {
  test('new-route pristine review, Back/Forward Stay and deliberate discard keep distinct caller outcomes', async () => {
    for (const unknown of [false, true])
      await withForm(async (page) => {
        await page.render();
        const disclosure = page.host.querySelector<HTMLDetailsElement>('[data-collection-presentation-settings]')!;
        await act(async () => {
          disclosure.open = true;
          page.edit(page.title(), '  ');
        });
        expect(page.unload()).toBe(false);
        await page.depart();
        expect(page.dialog()).toBeNull();
        expect(page.router.state.location.pathname).toBe('/away');
        await act(async () => {
          await page.router.navigate({ href: '/en/collections/new' });
        });
        await act(async () => {
          page.host.querySelector<HTMLElement>('#collection-visibility-private')!.click();
        });
        expect(page.unload()).toBe(true); // An explicit visibility choice alone is meaningful.
        await act(async () => {
          page.router.history.back();
        });
        await page.choose(false);
        expect(page.host.querySelector('#collection-visibility-private')!.getAttribute('aria-checked')).toBe('true');
        await page.fill('Keep this exact title', 'unlisted', 'game');
        const key = page.key();
        await page.depart();
        expect(page.dialog()!.textContent).toContain(page.m.library_collection_create_departure_description());
        await page.choose(false);
        expect(page.title().value).toBe('Keep this exact title');
        expect(page.description().value).toBe('Keep this exact title description');
        expect(selectValue(page.kind())).toBe('game');
        expect(page.key()).toBe(key);
        await act(async () => {
          page.router.history.back();
        });
        await page.choose(true);
        expect(page.router.state.location.pathname).toBe('/away');
        expect(page.calls).toHaveLength(0);
        await act(async () => {
          page.router.history.forward();
        });
        expect(page.title().value).toBe('');
        expect(page.key()).not.toBe(key);
        await page.fill('Dispatched caller');
        await page.submit();
        if (unknown) await page.settle(0, { ok: false, reason: 'unavailable' });
        await page.depart();
        expect(page.dialog()!.textContent).toContain(page.m.library_collection_create_departure_unknown());
        await page.choose(false);
        expect(page.action().getAttribute('aria-busy')).toBe(unknown ? 'false' : 'true');
        await page.depart();
        await page.choose(true);
        if (!unknown) await page.settle(0, success);
        expect(page.navigation).toEqual([]); // Discarded commands cannot later navigate this caller.
        expect(page.router.state.location.pathname).toBe('/away');
      });
  });

  test('invalid title creates no intent and correcting to the scalar boundary keeps raw text', async () => {
    await withForm(async (page) => {
      await page.render();
      await page.fill('😀'.repeat(201));
      const key = page.key();
      await page.submit();
      expect(page.calls).toHaveLength(0);
      expect(page.key()).toBe(key);
      expect(page.title().getAttribute('aria-invalid')).toBe('true');
      const title = ' ' + '😀'.repeat(199);
      await page.fill(title);
      await page.submit();
      expect(page.calls[0]!.data.title).toBe(title);
      await page.settle(0, success);
    });
  });

  test('viewer replacement retires private drafts and every late completion while the replacement can create', async () => {
    for (const result of staleResults)
      await withForm(async (page) => {
        await page.render();
        await page.fill('Originating private title', 'unlisted', 'game');
        await page.submit(true);
        expect(page.calls).toHaveLength(1);
        const oldKey = page.key();
        await page.depart('https://site.test/away');
        expect(page.dialog()).not.toBeNull();
        await page.render({ session: viewer('viewer-two', 'csrf-two') });
        expect(page.dialog()).toBeNull();
        expect(page.router.state.location.pathname).toBe('/en/collections/new');
        expect(page.title().value).toBe('');
        expect(page.description().value).toBe('');
        expect(selectValue(page.kind())).toBe('');
        expect(page.host.querySelector('[role="radio"][aria-checked="true"]')).toBeNull();
        expect(page.key()).not.toBe(oldKey);
        await page.fill('Replacement title');
        await page.submit(true);
        expect(page.calls).toHaveLength(2);
        const replacementKey = page.key();
        await page.settle(0, result);
        expect(page.navigation).toEqual([]);
        expect(page.host.querySelector('[role="alert"]')).toBeNull();
        expect(page.title().value).toBe('Replacement title');
        expect(page.key()).toBe(replacementKey);
        expect(page.action().getAttribute('aria-busy')).toBe('true');
        await page.submit(true);
        expect(page.calls).toHaveLength(2); // Old finally cannot unlock this pending lifetime.
        await page.settle(1, { ok: true, id: 'replacement-created-id' });
        expect(page.navigation).toEqual([page.href('replacement-created-id')]);
        expect(page.navigationBlocked).toEqual([false]);
      });
  });

  test('authority loss and unmount retire work even if the identical subject later returns', async () => {
    const losses = [
      { session: { ...viewer(), state: 'unknown' } satisfies Viewer },
      { session: { ...viewer(), state: 'signed-out' } satisfies Viewer },
      { session: { ...viewer(), state: 'unavailable' } satisfies Viewer },
      { session: { state: 'signed-in', csrfToken: 'present' } satisfies Viewer },
      { session: { ...viewer(), subject: '' } },
      { session: { ...viewer(), csrfToken: null } },
      { session: { ...viewer(), csrfToken: '' } },
      { admitted: false },
      { visible: false },
    ];
    for (const loss of losses)
      for (const result of staleResults)
        await withForm(async (page) => {
          await page.render(loss);
          expect(page.form()).toBeNull();
          expect(page.calls).toHaveLength(0);
          await page.render();
          await page.fill();
          await page.submit();
          const oldKey = page.key();
          await page.render(loss);
          expect(page.form()).toBeNull();
          await page.render();
          expect(page.title().value).toBe('');
          expect(page.key()).not.toBe(oldKey);
          await page.fill('Fresh lifetime');
          await page.submit();
          await page.settle(0, result);
          expect(page.navigation).toEqual([]);
          expect(page.host.querySelector('[role="alert"]')).toBeNull();
          expect(page.action().getAttribute('aria-busy')).toBe('true');
          await page.submit(true);
          expect(page.calls).toHaveLength(2);
          await page.settle(1, success);
          expect(page.navigation).toEqual([page.href(success.id)]);
        });
  });

  test('loader refresh and CSRF rotation preserve the exact uncertain request; correction waits for a definite refusal', async () => {
    for (const unknown of [{ ok: false, reason: 'unavailable' } as const, new Error('Reply lost')])
      await withForm(async (page) => {
        await page.render();
        await page.fill('  Exact title  ', 'unlisted', 'game');
        await act(async () => page.edit(page.description(), '  Exact description\nsecond line  '));
        await page.submit(true);
        const captured = page.calls[0]!.data;
        expect(captured).toEqual({
          title: '  Exact title  ',
          description: '  Exact description\nsecond line  ',
          visibility: 'unlisted',
          presentationKind: 'game',
          idempotencyKey: page.key(),
        });
        expect(page.calls[0]!.csrf).toBe('csrf-one');
        expect(page.calls[0]!.headers).toEqual([['x-csrf-token', 'csrf-one']]);
        await page.render({ session: viewer('viewer-one', 'csrf-two'), page: { ...loader(), types: [] } });
        expect(page.key()).toBe(captured.idempotencyKey);
        expect(page.title().value).toBe(captured.title);
        expect(page.description().value).toBe(captured.description);
        expect(selectValue(page.kind())).toBe('game');
        expect(page.action().getAttribute('aria-busy')).toBe('true');
        await page.settle(0, unknown);
        expect(page.locked()).toBe(true);
        expect(page.action().textContent).toBe(page.m.library_publication_retry());
        expect(page.host.querySelector('[role="alert"]')!.textContent).toBe(page.m.library_publication_unknown());
        await page.render({ session: viewer('viewer-one', 'csrf-three'), page: loader() });
        // Even forced DOM mutation cannot replace the already dispatched payload on an explicit retry.
        page.title().value = 'Unsent replacement title';
        page.description().value = 'Unsent replacement description';
        await page.depart();
        expect(page.dialog()!.textContent).toContain(page.m.library_collection_create_departure_unknown());
        await page.choose(false);
        expect(page.key()).toBe(captured.idempotencyKey);
        await page.submit(true);
        expect(page.calls).toHaveLength(2);
        expect(page.calls[1]!.sender).toBe(page.calls[0]!.sender);
        expect(page.calls[1]!.data).toEqual(captured);
        expect(page.calls[1]!.headers).toEqual(page.calls[0]!.headers);
        expect(page.calls[1]!.csrf).toBe('csrf-one');
        await page.settle(1, { ok: false, reason: 'unavailable' });
        expect(page.key()).toBe(captured.idempotencyKey);
        await page.submit();
        expect(page.calls[2]!.data).toEqual(captured);
        await page.settle(2, { ok: false, reason: 'invalid' });
        expect(page.locked()).toBe(false);
        expect(page.key()).not.toBe(captured.idempotencyKey);
        expect(page.host.querySelector('[role="alert"]')!.textContent).toBe(page.m.error_message());
        await page.fill('Deliberate correction', 'public', 'book');
        await page.submit(true);
        expect(page.calls).toHaveLength(4);
        expect(page.calls[3]!.data).toEqual({
          title: 'Deliberate correction',
          description: 'Deliberate correction description',
          visibility: 'public',
          presentationKind: 'book',
          idempotencyKey: page.key(),
        });
        await page.depart(unknown instanceof Error ? 'https://site.test/away' : undefined);
        await page.settle(3, success);
        expect(page.navigation).toEqual([page.href(success.id)]);
        expect(page.navigationBlocked).toEqual([false]);
        expect(page.dialog()).toBeNull();
        expect(page.router.state.location.pathname).toBe('/en/collections/new');
      });
  });

  test('a renewed sender cannot replace the original sender or credentials for an uncertain create', async () => {
    await withForm(async (page) => {
      const originalSender = page.createSender();
      const renewedSender = page.createSender();
      await page.render({ sender: originalSender });
      await page.fill('Retained create', 'unlisted', 'game');
      await page.submit();
      const original = page.calls[0]!;
      await page.settle(0, { ok: false, reason: 'unavailable' });

      await page.render({ session: viewer('viewer-one', 'csrf-two'), sender: renewedSender });
      await page.submit();
      expect(page.calls).toHaveLength(2);
      expect(page.calls[1]!.sender).toBe(originalSender);
      expect(page.calls[1]!.headers).toEqual(original.headers);
      expect(page.calls[1]!.data).toEqual(original.data);
      await page.settle(1, success);
      expect(page.navigation).toEqual([page.href(success.id)]);
    });
  });

  test('uncertain feedback and intent are private to their viewer, and healthy guarded hydration remains usable', async () => {
    await withForm(async (page) => {
      await page.render();
      expect(page.serverHtml).toContain(page.m.library_collection_new());
      expect(page.serverHtml).not.toContain('data-presentation-review-trigger');
      expect(page.serverHtml).not.toContain('<form');
      expect(page.hydrationErrors).toEqual([]);
      expect(page.title().required).toBe(true);
      expect(page.title().hasAttribute('maxlength')).toBe(false);
      expect(page.action().disabled).toBe(true);
      await page.submit();
      expect(page.calls).toHaveLength(0); // No default visibility is invented.
      await page.fill('Private unknown');
      await page.submit();
      await page.settle(0, new Error('Unknown outcome'));
      const oldKey = page.key();
      await page.render({ session: viewer('viewer-two') });
      expect(page.host.querySelector('[role="alert"]')).toBeNull();
      expect(page.locked()).toBe(false);
      expect(page.title().value).toBe('');
      expect(page.key()).not.toBe(oldKey);
      await page.fill('Healthy current create', 'public', 'book');
      await page.submit(true);
      expect(page.calls).toHaveLength(2);
      await page.settle(1, { ok: true, id: 'actual returned/id' });
      expect(page.navigation).toEqual([page.href('actual returned/id')]);
      await page.submit(true);
      expect(page.calls).toHaveLength(2);
    }, true);
  });
});
