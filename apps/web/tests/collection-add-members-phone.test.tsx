import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode } from 'react';
import * as start from '../.storybook/react-start';
import members from '../src/kernel/recorded/library-collection-members.json';
import type { CollectionWriteResult } from '../src/library/collections/editor/collection-edit';
import type { SessionEnv } from '../src/session/client';

// UNRUN mounted coverage. The real picker, form, router and scoped admission consume supplied
// search/command outcomes. DOM classes are regression guards, never physical layout proof.
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/collections/alpha' });
const previous = new Map<string, PropertyDescriptor | undefined>();
for (const name of [
  'window',
  'document',
  'navigator',
  'location',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'HTMLButtonElement',
  'HTMLAnchorElement',
  'HTMLFormElement',
  'Element',
  'Node',
  'Document',
  'DocumentFragment',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  const value = window[name as keyof typeof window];
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: typeof value === 'function' && /^[a-z]/.test(name) ? value.bind(window) : value,
  });
}
previous.set('IS_REACT_ACT_ENVIRONMENT', Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT'));
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
  await import('@tanstack/react-router');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const { CollectionAddMembers } = await import('../src/library/collections/editor/collection-add-members');
const edits = await import('../src/library/collections/editor/collection-edit');
const { addCollectionMemberRecord } = await import('../src/library/collections/collection-records');
const { createKernelClient } = await import('@rezics/client');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
const locale = getLocale();
setLocale('en', { reload: false });
afterAll(async () => {
  setLocale(locale, { reload: false });
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const title = `Selected subject 0 — ${'Long multilingual title 閱讀 読書 '.repeat(8)}${'界'.repeat(180)}`;
const exactNote = `  Original occurrence 0\n\t${'😀'.repeat(973)}\n `;
const csrfOne = 'A'.repeat(22);
const csrfTwo = 'B'.repeat(22);
const subject = members.members[0]!.subject;
const replacementSubject = members.members[1]!.subject;
const success: CollectionWriteResult = { ok: true, id: 'new-occurrence' };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const settle = (work: () => void = () => {}) =>
  act(async () => {
    work();
    await Bun.sleep(10);
  });
async function until(read: () => boolean) {
  for (let count = 0; count < 60 && !read(); count++) await settle();
  expect(read()).toBe(true);
}
function propsOf<T>(element: Element): T {
  return Object.entries(element).find(([key]) => key.startsWith('__reactProps$'))![1] as T;
}
async function mounted() {
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
  const viewer = (subject = 'alice', csrfToken = csrfOne) => ({ state: 'signed-in', subject, csrfToken });
  client.setQueryData(sessionQuery.queryKey, viewer());
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/en/collections/alpha'] }),
  });
  await router.load();
  let collectionId = 'alpha';
  let visibility: 'private' | 'public' = 'private';
  let visible = true;
  let closes = 0;
  const reloads: ReturnType<typeof deferred<void>>[] = [];
  const calls: {
    data: Parameters<typeof edits.addCollectionMember>[0]['data'];
    csrf: string | null;
    sender: 'original' | 'renewed';
    request?: Request;
    result: ReturnType<typeof deferred<Response>>;
  }[] = [];
  const originalSender = edits.addCollectionMember;
  const send = (input: Parameters<typeof edits.addCollectionMember>[0], sender: 'original' | 'renewed') => {
    const result = deferred<Response>();
    const csrf = new Headers(input.headers).get('X-CSRF-Token');
    const call: (typeof calls)[number] = { data: structuredClone(input.data), csrf, sender, result };
    calls.push(call);
    const native = createKernelClient('https://kernel.test', {
      fetch: (async (target, init) => {
        call.request = new Request(target, init);
        return result.promise;
      }) as typeof fetch,
    });
    const session = client.getQueryData<{ subject: string; csrfToken: string }>(sessionQuery.queryKey)!;
    const credential = async () => ({ status: 'active', accessToken: 'native-test', ...session });
    const env = {
      AUTH_ISSUER: 'https://auth.test',
      API_RESOURCE: 'https://kernel.test',
      WEBSITE_SCOPES: 'openid',
      WEBSITE_CLIENT_ID: 'web-test',
      WEBSITE_CLIENT_KEY: '{}',
      SITE_ORIGINS: 'https://site.test',
      SESSIONS: { idFromName: (name: string) => name, get: () => ({ credential, credentialIfFresh: credential }) },
    } as unknown as Partial<SessionEnv>;
    return addCollectionMemberRecord(
      native,
      new Request(window.location.href, {
        method: 'POST',
        headers: {
          cookie: `__Host-rezics_session=${'a'.repeat(43)}`,
          origin: 'https://site.test',
          'X-CSRF-Token': csrf ?? '',
        },
      }),
      env,
      input.data,
    );
  };
  const add = spyOn(edits, 'addCollectionMember').mockImplementation((input) => send(input, 'original'));
  const searches: string[] = [];
  const transport = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    searches.push(url.pathname + url.search);
    expect(url.pathname).toBe('/api/search/suggestions');
    const corrected = url.searchParams.get('q') === 'Corrected';
    const selected = corrected ? replacementSubject : subject;
    return Response.json({
      subjects: [
        {
          id: selected.id,
          type: selected.type,
          labels: { en: title },
          facts: {},
          summary: null,
        },
      ],
      types: { [selected.type]: { en: corrected ? 'Video game' : 'Book' } },
    });
  });
  const render = () =>
    settle(() =>
      root.render(
        <StrictMode>
          <QueryClientProvider client={client}>
            <RouterContextProvider router={router}>
              {visible ? (
                <CollectionAddMembers
                  collectionId={collectionId}
                  title="Night crossings"
                  visibility={visibility}
                  onReview={async () => {
                    visibility = 'public';
                    return visibility;
                  }}
                  onAdded={() => {
                    const reload = deferred<void>();
                    reloads.push(reload);
                    return reload.promise;
                  }}
                  onClose={() => {
                    closes++;
                  }}
                />
              ) : null}
            </RouterContextProvider>
          </QueryClientProvider>
        </StrictMode>,
      ),
    );
  const admit = async () => {
    await settle(() => {
      const current = browserObservation(client).getSnapshot();
      expect(current.state).toBe('signed-in');
      if (current.state === 'signed-in')
        client.setQueryData(viewerExposureQuery(current.observation).queryKey, {
          subject: current.observation.subject,
          admitted: ['collections'],
        });
    });
  };
  const form = () => host.querySelector('form')!;
  const submit = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const cancel = () =>
    [...host.querySelectorAll('button')].find((button) => button.textContent === m.library_collection_cancel())!;
  const input = () => host.querySelector<HTMLInputElement>('[role="combobox"]')!;
  const note = () => host.querySelector<HTMLTextAreaElement>('textarea')!;
  const choose = async (query = 'Original') => {
    await settle(() => {
      input().focus();
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input(), query);
      input().dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType: 'insertText', data: query }));
    });
    await until(() => !!document.querySelector('[role="option"]'));
    await settle(() => document.querySelector<HTMLElement>('[role="option"]')!.click());
    expect(input().value).toBe(title);
    const review = host.querySelector('[data-collection-add-review]')!;
    expect(review.textContent).toContain(title);
    expect(review.textContent).toContain(query === 'Corrected' ? 'Video game' : 'Book');
    if (!host.querySelector('details')!.open) await settle(() => host.querySelector('summary')!.click());
  };
  const changeNote = (value: string) =>
    settle(() => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(note(), value);
      note().dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  await render();
  await admit();
  return {
    host,
    client,
    router,
    calls,
    reloads,
    searches,
    form,
    submit,
    cancel,
    input,
    note,
    choose,
    changeNote,
    review: async () => {
      await settle(() =>
        [...host.querySelectorAll('button')]
          .find((button) => button.textContent === m.collection_save_review_current())!
          .click(),
      );
      await render();
    },
    admit,
    withdraw: () =>
      settle(() => {
        const current = browserObservation(client).getSnapshot();
        expect(current.state).toBe('signed-in');
        if (current.state === 'signed-in')
          client.setQueryData(viewerExposureQuery(current.observation).queryKey, {
            subject: current.observation.subject,
            admitted: [],
          });
      }),
    renewSender: () =>
      Object.defineProperty(edits, 'addCollectionMember', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: (input: Parameters<typeof edits.addCollectionMember>[0]) => send(input, 'renewed'),
      }),
    get closes() {
      return closes;
    },
    click: () => settle(() => submit().click()),
    outcome: (index: number, result: CollectionWriteResult | Error) =>
      settle(() => {
        if (result instanceof Error) calls[index]!.result.reject(result);
        else
          calls[index]!.result.resolve(
            result.ok
              ? Response.json({ member: { ...members.members[0]!, id: result.id } }, { status: 201 })
              : Response.json(
                  { code: result.reason === 'full' ? 'collection_full' : result.reason },
                  { status: result.reason === 'unavailable' ? 503 : 409 },
                ),
          );
      }),
    reload: (index: number, error?: Error) =>
      settle(() => {
        if (error) reloads[index]!.reject(error);
        else reloads[index]!.resolve();
      }),
    renew: async (subject = 'alice', csrf = csrfTwo) => {
      await settle(() => client.setQueryData(sessionQuery.queryKey, viewer(subject, csrf)));
      await admit();
    },
    replace: async (address: string) => {
      collectionId = address;
      await render();
    },
    show: async (shown: boolean) => {
      visible = shown;
      await render();
      if (shown) await admit();
    },
    async close() {
      await act(async () => root.unmount());
      client.clear();
      add.mockRestore();
      Object.defineProperty(edits, 'addCollectionMember', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: originalSender,
      });
      transport.mockRestore();
      host.remove();
    },
  };
}
type UI = Awaited<ReturnType<typeof mounted>>;
async function withForm(run: (ui: UI) => Promise<void>) {
  const ui = await mounted();
  try {
    await run(ui);
  } finally {
    await ui.close();
  }
}
test('actual selected subject, note, error and footer preserve full text and correctable occurrence operands', async () => {
  await withForm(async (ui) => {
    expect(ui.submit().disabled).toBe(true);
    expect(ui.submit().textContent).toBe(m.library_collection_add_selected());
    expect(ui.cancel().textContent).toBe(m.library_collection_cancel());
    await ui.choose();
    expect(ui.form().querySelector('button button, button a, summary button, summary a')).toBeNull();
    const note = ui.note();
    expect(ui.host.querySelector('label')!.htmlFor).toBe(note.id);
    expect(note.hasAttribute('maxlength')).toBe(false);
    await ui.changeNote('😀'.repeat(1001));
    await ui.click();
    expect(ui.calls).toHaveLength(0);
    expect(note.getAttribute('aria-invalid')).toBe('true');
    expect(note.value).toBe('😀'.repeat(1001));
    await ui.changeNote(exactNote);
    expect(note.value).toBe(exactNote);
    await ui.click();
    expect(ui.calls).toHaveLength(1);
    expect(ui.calls[0]!.data).toEqual({
      collectionId: 'alpha',
      subjectId: subject.id,
      expectedVisibility: 'private',
      note: exactNote,
      idempotencyKey: expect.any(String),
    });
    expect(ui.calls[0]!.csrf).toBe(csrfOne);
    const native = ui.calls[0]!.request!;
    expect(new URL(native.url).pathname).toBe('/v1/collections/alpha/members');
    expect(native.method).toBe('POST');
    expect(native.headers.get('authorization')).toBe('Bearer native-test');
    expect(native.headers.get('idempotency-key')).toBe(JSON.stringify(ui.calls[0]!.data.idempotencyKey));
    expect(native.headers.get('X-CSRF-Token')).toBe(csrfOne);
    expect(await native.json()).toEqual({
      target: { family: 'subject', id: subject.id },
      expectedVisibility: 'private',
      note: exactNote,
    });
    expect(ui.submit().getAttribute('aria-busy')).toBe('true');
    expect(ui.input().disabled && note.disabled && ui.cancel().disabled).toBe(true);
    await ui.outcome(0, { ok: false, reason: 'full' });
    const error = ui.host.querySelector('[role="alert"]')!;
    expect(error.textContent).toBe(m.library_collection_full());
    expect(ui.form().getAttribute('aria-describedby')).toBe(error.id);
    expect(ui.submit().getAttribute('aria-describedby')).toBe(error.id);
    expect(note.disabled).toBe(false);
    await ui.changeNote('Corrected note 0');
    await ui.click();
    expect(ui.calls[1]!.data.note).toBe('Corrected note 0');
    expect(ui.calls[1]!.data.idempotencyKey).not.toBe(ui.calls[0]!.data.idempotencyKey);
    await ui.outcome(1, { ok: false, reason: 'conflict' });
    expect(ui.host.querySelector('[role="alert"]')!.textContent).toBe(m.collection_save_conflict_help());
    expect(ui.submit()).toBeNull();
    await ui.review();
    expect(ui.note().value).toBe('Corrected note 0');
    expect(ui.form().textContent).toContain(m.collection_sharing_notes());
    expect(ui.calls).toHaveLength(2);
    await ui.choose('Corrected');
    expect(ui.note().value).toBe('');
    expect(ui.form().hasAttribute('aria-describedby')).toBe(false);
    await ui.changeNote('Corrected note 1');
    await ui.click();
    expect(ui.calls[2]!.data).toMatchObject({
      collectionId: 'alpha',
      subjectId: replacementSubject.id,
      expectedVisibility: 'public',
      note: 'Corrected note 1',
    });
    expect(ui.calls[2]!.data.idempotencyKey).not.toBe(ui.calls[1]!.data.idempotencyKey);
    await ui.outcome(2, { ok: false, reason: 'conflict' });
    expect(ui.searches).toEqual([
      '/api/search/suggestions?q=Original&locale=en&picker=subject',
      '/api/search/suggestions?q=Corrected&locale=en&picker=subject',
    ]);
    expect(ui.reloads).toHaveLength(0);
    await settle(() => ui.cancel().click());
    expect(ui.closes).toBe(1);
    await settle(() => ui.form().dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    expect(ui.calls).toHaveLength(3);
  });
});

test('unavailable or thrown uncertainty retains exact input/key; accepted recovery retries only independent reload', async () => {
  for (const outcome of [{ ok: false, reason: 'unavailable' } as const, new Error('Response lost')])
    await withForm(async (ui) => {
      await ui.choose();
      await ui.changeNote(exactNote);
      await ui.click();
      const exact = structuredClone(ui.calls[0]!.data);
      await ui.outcome(0, outcome);
      expect(ui.note().disabled && ui.input().disabled).toBe(true);
      expect(ui.submit().textContent).toBe(m.library_collection_add_retry_action());
      expect(ui.host.querySelector('[role="alert"]')!.textContent).toBe(m.error_message());
      await ui.changeNote('Attempted replacement');
      await ui.withdraw();
      await ui.click();
      expect(ui.calls).toHaveLength(1);
      expect(ui.form().hidden).toBe(true);
      await ui.renew();
      ui.renewSender();
      expect(ui.calls).toHaveLength(1);
      await ui.click();
      expect(ui.calls).toHaveLength(2);
      expect(ui.calls[1]!.data).toEqual(exact);
      expect(ui.calls[1]!.csrf).toBe(ui.calls[0]!.csrf);
      expect(ui.calls[1]!.csrf).toBe(csrfOne);
      expect(ui.calls[1]!.sender).toBe('original');
      expect(ui.calls[1]!.request!.headers.get('X-CSRF-Token')).toBe(csrfOne);
      expect(ui.calls[1]!.request!.headers.get('idempotency-key')).toBe(JSON.stringify(exact.idempotencyKey));
      await ui.outcome(1, success);
      expect(ui.reloads).toHaveLength(1);
      await ui.withdraw();
      await ui.reload(0, new Error('Read unavailable'));
      await ui.admit();
      expect(ui.submit().textContent).toBe(m.library_collection_reload());
      expect(ui.note().value).toBe(exactNote);
      await ui.click();
      expect(ui.calls).toHaveLength(2);
      expect(ui.reloads).toHaveLength(2);
      await ui.reload(1);
      expect(ui.closes).toBe(1);
      await ui.click();
      expect(ui.reloads).toHaveLength(2);
      await ui.show(false);
      await ui.show(true);
      await ui.choose();
      await ui.click();
      expect(ui.calls[2]!.data.subjectId).toBe(exact.subjectId);
      expect(ui.calls[2]!.data.note).toBeNull();
      expect(ui.calls[2]!.data.idempotencyKey).not.toBe(exact.idempotencyKey);
      expect(ui.searches).toHaveLength(2);
    });
});

test('cancel, viewer/address ABA and unmount retire retained callbacks and late reloads without incidental requests', async () => {
  for (const boundary of ['cancel', 'viewer', 'address', 'unmount'] as const)
    await withForm(async (ui) => {
      await ui.choose();
      await ui.changeNote('A original note');
      const old = propsOf<{ onSubmit: (event: { preventDefault(): void }) => void }>(ui.form()).onSubmit;
      await ui.click();
      await ui.outcome(0, boundary === 'viewer' ? { ok: false, reason: 'unavailable' } : success);
      if (boundary === 'cancel') {
        await ui.reload(0, new Error('Reload failed'));
        await settle(() => ui.cancel().click());
      } else if (boundary === 'viewer') {
        await settle(() => {
          ui.client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'bob', csrfToken: 'bob' });
          ui.client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: csrfOne });
          old({ preventDefault() {} });
        });
        await ui.admit();
      } else if (boundary === 'address') {
        const fromLocation = ui.router.state.location;
        await settle(() => {
          for (const href of ['/en/collections/beta', '/en/collections/alpha'])
            ui.router.emit({
              type: 'onBeforeNavigate',
              fromLocation,
              toLocation: { ...fromLocation, publicHref: href },
              pathChanged: true,
              hrefChanged: true,
              hashChanged: false,
            });
          old({ preventDefault() {} });
        });
        await ui.replace('beta');
        await ui.replace('alpha');
      } else {
        await ui.show(false);
        await ui.show(true);
      }
      await settle(() => old({ preventDefault() {} }));
      if (boundary !== 'cancel' && boundary !== 'viewer') await ui.reload(0);
      expect(ui.calls).toHaveLength(1);
      expect(ui.reloads).toHaveLength(boundary === 'viewer' ? 0 : 1);
      expect(ui.closes).toBe(boundary === 'cancel' ? 1 : 0);
      expect(ui.host.querySelector('[role="alert"]')?.textContent ?? null).toBe(
        boundary === 'cancel' ? m.error_message() : null,
      );
      expect(ui.searches).toHaveLength(1);
    });
});
