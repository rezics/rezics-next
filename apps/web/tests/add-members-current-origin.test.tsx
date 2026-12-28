import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, startTransition, StrictMode, Suspense } from 'react';
import type { EntityPickerProps, EntityPickerSubject } from '@rezics/ui/entity-picker';
import * as start from '../.storybook/react-start';
import members from '../src/kernel/recorded/library-collection-members.json';
import type { CollectionWriteResult } from '../src/library/collections/editor/collection-edit';

// The picker fixture and controlled BFF results do not prove native authorization or browser behavior.
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const subjects: EntityPickerSubject[] = members.members.map(({ subject }) => ({
  id: subject.id,
  title: subject.label.value,
  types: subject.types,
  typeLabel: 'Book',
  cover: null,
}));
function PickerFixture({ label, value, onValueChange, disabled }: EntityPickerProps) {
  return (
    <select
      aria-label={label}
      value={value?.[0]?.id ?? ''}
      disabled={disabled}
      onChange={(event) => onValueChange?.(subjects.filter((subject) => subject.id === event.target.value))}
    >
      <option value="" />
      {subjects.map((subject) => (
        <option key={subject.id} value={subject.id}>
          {subject.title}
        </option>
      ))}
    </select>
  );
}
mock.module('@rezics/ui/entity-picker', () => ({ EntityPicker: PickerFixture }));
afterAll(() => mock.restore());

type Viewer = { state: 'signed-in' | 'signed-out' | 'unknown'; subject?: string | null; csrfToken: string | null };
const viewer = (subject = 'viewer-one', csrfToken = 'csrf-one'): Viewer => ({ state: 'signed-in', subject, csrfToken });
const collection = 'collection-one';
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
function callbacks() {
  const reloads: ReturnType<typeof deferred<void>>[] = [];
  let closes = 0;
  return {
    reloads,
    get closes() {
      return closes;
    },
    onAdded: () => {
      const read = deferred<void>();
      reloads.push(read);
      return read.promise;
    },
    onClose: () => closes++,
  };
}

const suspended = new Promise<never>(() => {});
function CommitGate({ suspend }: { suspend: boolean }) {
  if (suspend) throw suspended;
  return null;
}

async function mountForm() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/collections/one' });
  const restoreDomGlobals = installReactGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    HTMLFormElement: window.HTMLFormElement,
    location: window.location,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
    await import('@tanstack/react-router');
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [window.location.pathname] }),
  });
  await router.load();
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const { sessionQuery } = await import('../src/session/query');
  const edits = await import('../src/library/collections/editor/collection-edit');
  const { CollectionAddMembers } = await import('../src/library/collections/editor/collection-add-members');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const lifetime = browserObservation(client);
  const stopViewer = lifetime.subscribeCache(() => {});
  const setSession = (session: Viewer) => {
    const current = client.getQueryData<Viewer>(sessionQuery.queryKey);
    // An admission-only change must not create a new viewer observation.
    if (
      current?.state === session.state &&
      current.subject === session.subject &&
      current.csrfToken === session.csrfToken
    )
      return;
    client.setQueryData(sessionQuery.queryKey, session);
  };
  const exposure = () => {
    const snapshot = lifetime.getSnapshot();
    return snapshot.state === 'signed-in' ? snapshot.observation : undefined;
  };
  const admit = (allowed: boolean) => {
    const observation = exposure();
    if (observation)
      client.setQueryData(viewerExposureQuery(observation).queryKey, {
        subject: observation.subject,
        admitted: allowed ? ['collections'] : [],
      });
  };
  setSession(viewer());
  admit(true);
  // Public admission must never authorize a signed-out add.
  client.setQueryData(['exposure', 'anonymous'], ['collections']);
  const calls: {
    data: { collectionId: string; subjectId: string; note: string | null; idempotencyKey: string };
    csrf: string | null;
    work: ReturnType<typeof deferred<CollectionWriteResult>>;
  }[] = [];
  const transport = spyOn(edits, 'addCollectionMember').mockImplementation((input) => {
    const work = deferred<CollectionWriteResult>();
    calls.push({ data: structuredClone(input.data), csrf: new Headers(input.headers).get('X-CSRF-Token'), work });
    return work.promise;
  });
  const events = callbacks();
  const render = async ({
    collectionId = collection,
    session,
    admitted,
    handlers = events,
    visible = true,
    suspend = false,
  }: {
    collectionId?: string;
    session?: Viewer;
    admitted?: boolean;
    handlers?: ReturnType<typeof callbacks>;
    visible?: boolean;
    suspend?: boolean;
  } = {}) => {
    await act(async () => {
      if (session !== undefined) setSession(session);
      if (session !== undefined || admitted !== undefined) admit(admitted ?? true);
      const tree = (
        <StrictMode>
          <QueryClientProvider client={client}>
            <RouterContextProvider router={router}>
              <Suspense fallback={null}>
                {visible ? (
                  <CollectionAddMembers
                    collectionId={collectionId}
                    title="Summer reading"
                    visibility="public"
                    onReview={async () => 'public'}
                    {...handlers}
                  />
                ) : null}
                <CommitGate suspend={suspend} />
              </Suspense>
            </RouterContextProvider>
          </QueryClientProvider>
        </StrictMode>
      );
      if (suspend) startTransition(() => root.render(tree));
      else root.render(tree);
    });
  };
  const form = () => host.querySelector('form')!;
  const action = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const picker = () => host.querySelector<HTMLSelectElement>('select')!;
  const note = () => host.querySelector<HTMLTextAreaElement>('textarea')!;
  const choose = async (index = 0) => {
    await act(async () => {
      picker().value = subjects[index]!.id;
      picker().dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  };
  const changeNote = async (value: string) => {
    await act(async () => {
      const details = note().closest('details')!;
      if (!details.open) details.querySelector('summary')!.click();
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(note(), value);
      note().dispatchEvent(new window.Event('input', { bubbles: true }));
    });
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
  const reload = async (handlers = events, error?: Error, index = 0) => {
    await act(async () => {
      if (error) handlers.reloads[index]!.reject(error);
      else handlers.reloads[index]!.resolve();
    });
  };
  return {
    host,
    session: setSession,
    admission: admit,
    removeSession: () => client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true }),
    removeAdmission: () => client.removeQueries({ queryKey: viewerExposureQuery(exposure()).queryKey, exact: true }),
    retained() {
      // Happy DOM enumerates form controls instead of the form's own properties.
      const key = Object.getOwnPropertyNames(action()).find((name) => name.startsWith('__reactProps$'));
      if (!key) throw new Error('Expected committed React handlers');
      const props = <T,>(element: Element): T => Reflect.get(element, key) as T;
      type Edit = { onChange: (event: { target: { value: string } }) => void };
      const { onSubmit } = props<{ onSubmit: (event: { preventDefault(): void }) => void }>(form());
      const select = props<Edit>(picker()).onChange;
      const edit = props<Edit>(note()).onChange;
      const { onClick } = props<{ onClick: () => void }>(host.querySelector('button[type="button"]')!);
      return {
        submit: () => onSubmit({ preventDefault() {} }),
        select: (index = 1) => select({ target: { value: subjects[index]!.id } }),
        note: (value = 'Retired edit') => edit({ target: { value } }),
        cancel: onClick,
      };
    },
    m,
    calls,
    events,
    render,
    form,
    action,
    picker,
    note,
    choose,
    changeNote,
    submit,
    settle,
    reload,
    async dispose() {
      await act(async () => root.unmount());
      stopViewer();
      client.clear();
      transport.mockRestore();
      host.remove();
      await window.happyDOM.close();
      restoreDomGlobals();
    },
  };
}
async function withForm(run: (page: Awaited<ReturnType<typeof mountForm>>) => Promise<void>) {
  const page = await mountForm();
  try {
    await run(page);
  } finally {
    await page.dispose();
  }
}

test('Collection Add Members retires stale callbacks and keeps drafts only for the same owner', async () => {
  const losses: { lose: (page: Page) => void; retireOwner?: boolean }[] = [
    { lose: (page) => page.session(viewer('viewer-two', 'replacement-token')), retireOwner: true },
    { lose: (page) => page.session({ ...viewer(), state: 'signed-out' }), retireOwner: true },
    { lose: (page) => page.session({ ...viewer(), state: 'unknown' }) },
    { lose: (page) => page.session({ ...viewer(), subject: null }) },
    { lose: (page) => page.session(viewer('')) },
    { lose: (page) => page.session({ ...viewer(), csrfToken: null }) },
    { lose: (page) => page.session(viewer('viewer-one', '')) },
    { lose: (page) => page.admission(false) },
    { lose: (page) => page.removeSession() },
    { lose: (page) => page.removeAdmission() },
  ];
  for (const { lose, retireOwner } of losses)
    await withForm(async (page) => {
      await page.render();
      await page.choose();
      await page.changeNote('Original draft');
      const old = page.retained();
      const node = page.form();
      await act(async () => {
        lose(page);
        expect(page.form()).toBe(node); // No replacement React commit has happened.
        old.select();
        old.note();
        old.submit();
        old.cancel();
        page.session(viewer());
        page.admission(true);
        old.select();
        old.note();
        old.submit();
        old.cancel(); // Observed ABA cannot revive the old callbacks.
        expect(page.calls).toHaveLength(0);
        expect(page.events.closes).toBe(0);
      });
      await page.render();
      expect(page.picker().value).toBe(retireOwner ? '' : subjects[0]!.id);
      if (!retireOwner) expect(page.note().value).toBe('Original draft');
      await page.choose(1);
      await page.submit(true);
      expect(page.calls).toHaveLength(1);
      expect(page.calls[0]!.data.subjectId).toBe(subjects[1]!.id);
      expect(page.calls[0]!.data.note).toBe(retireOwner ? null : 'Original draft');
      await page.settle(0, success);
      await page.reload();
      expect(page.events.closes).toBe(1);
    });
});

type Page = Awaited<ReturnType<typeof mountForm>>;

test('Address replacement retires callbacks during a suspended render; returning and unmounting cannot revive them', async () => {
  await withForm(async (page) => {
    await page.render();
    await page.choose();
    const old = page.retained();
    const node = page.form();
    await page.render({ collectionId: 'collection-two', suspend: true });
    expect(page.form()).toBe(node); // Address B was observed, but its tree cannot commit yet.
    await act(async () => {
      old.select();
      old.note();
      old.submit();
      old.cancel();
    });
    expect(page.calls).toHaveLength(0);
    expect(page.events.closes).toBe(0);
    await page.render();
    expect(page.picker().value).toBe('');
    await page.choose();
    const returning = page.retained();
    await page.render({ visible: false });
    await page.render();
    await act(async () => {
      old.submit();
      returning.select();
      returning.note();
      returning.submit();
      returning.cancel();
    });
    expect(page.calls).toHaveLength(0);
    expect(page.events.closes).toBe(0);
    await page.choose(1);
    await page.submit();
    expect(page.calls).toHaveLength(1);
    expect(page.calls[0]!.data.collectionId).toBe(collection);
  });
});

test('Retired add and reload continuations cannot paint, close or unlock B while B is working, including ABA', async () => {
  for (const phase of ['add', 'reload'] as const)
    for (const outcome of [success, { ok: false, reason: 'full' } as const, new Error('Late failure')])
      await withForm(async (page) => {
        await page.render();
        await page.choose();
        const old = page.retained();
        await page.submit();
        if (phase === 'reload') await page.settle(0, success);
        await act(async () => {
          page.session(viewer('viewer-two', 'csrf-two'));
          page.session(viewer());
          page.admission(false);
          page.admission(true);
          old.cancel();
        });
        const next = callbacks();
        await page.render({ session: viewer('viewer-two', 'csrf-two'), handlers: next });
        await page.choose(1);
        await page.changeNote('B stays busy');
        await page.submit();
        if (phase === 'add') await page.settle(0, outcome);
        else await page.reload(page.events, outcome instanceof Error ? outcome : undefined);
        await act(async () => {
          old.select();
          old.note();
          old.submit();
          old.cancel();
        });
        expect(page.events.closes + next.closes).toBe(0);
        expect(next.reloads).toHaveLength(0);
        expect(page.host.querySelector('[role="alert"]')).toBeNull();
        expect(page.note().value).toBe('B stays busy');
        expect(page.action().getAttribute('aria-busy')).toBe('true');
        await page.submit(true);
        expect(page.calls).toHaveLength(2);
        expect(page.calls[1]!.csrf).toBe('csrf-two');
        await page.settle(1, success);
        await page.reload(next);
        expect(next.closes).toBe(1);
      });
});

test('changing Collection or leaving the form retires the pending occurrence even for the same viewer', async () => {
  for (const change of ['collection', 'unmount', 'sign-out'] as const) {
    await withForm(async (page) => {
      await page.render();
      await page.choose();
      await page.changeNote('Original private note');
      await page.submit();
      if (change === 'unmount') await page.render({ visible: false });
      if (change === 'sign-out') {
        await page.render({ session: { state: 'signed-out', csrfToken: null } });
        expect(page.form().hidden).toBe(true);
      }
      const next = callbacks();
      const collectionId = change === 'collection' ? 'collection-two' : collection;
      await page.render({ collectionId, session: viewer(), handlers: next });
      expect(page.picker().value).toBe('');
      expect(page.note()).toBeNull();
      await page.choose(1);
      await page.changeNote('Replacement note');
      await page.submit();
      expect(page.calls[1]!.data).toMatchObject({ collectionId, subjectId: subjects[1]!.id });
      expect(page.calls[1]!.data.idempotencyKey).not.toBe(page.calls[0]!.data.idempotencyKey);
      await page.settle(0, success);
      expect(page.events.reloads).toHaveLength(0);
      expect(page.events.closes + next.closes).toBe(0);
      expect(page.note().value).toBe('Replacement note');
      expect(page.action().getAttribute('aria-busy')).toBe('true');
      await page.submit();
      expect(page.calls).toHaveLength(2);
      await page.settle(1, success);
      await page.reload(next);
      expect(next.closes).toBe(1);
    });
  }
});

test('an accepted add during an admission gap waits for an explicit reload and never repeats the write', async () => {
  await withForm(async (page) => {
    await page.render();
    await page.choose();
    await page.changeNote('Keep this exact note');
    await page.submit();
    await page.render({ admitted: false });
    expect(page.form().hidden).toBe(true);
    await page.settle(0, success);
    expect(page.events.reloads).toHaveLength(0);
    expect(page.events.closes).toBe(0);
    await page.render({ session: viewer('viewer-one', 'rotated-csrf'), admitted: true });
    expect(page.form().hidden).toBe(false);
    expect(page.picker().disabled).toBe(true);
    expect(page.note().value).toBe('Keep this exact note');
    expect(page.action().textContent).toBe(page.m.library_collection_reload());
    await page.submit(true);
    expect(page.calls).toHaveLength(1);
    expect(page.events.reloads).toHaveLength(1);
    await page.reload();
    expect(page.events.closes).toBe(1);
  });
});

test('Unavailable and thrown adds freeze exact occurrence input and key through attempted edits and same-viewer token rotation', async () => {
  for (const outcome of [{ ok: false, reason: 'unavailable' } as const, new Error('Response lost')])
    await withForm(async (page) => {
      await page.render();
      await page.choose();
      const originalNote = '  Exact original note\n';
      await page.changeNote(originalNote);
      const old = page.retained();
      await page.submit(true);
      const captured = page.calls[0]!.data;
      expect(captured).toMatchObject({ collectionId: collection, subjectId: subjects[0]!.id, note: originalNote });
      expect(page.calls[0]!.csrf).toBe('csrf-one');
      await act(async () => old.cancel());
      expect(page.events.closes).toBe(0);
      await page.settle(0, outcome);
      expect(page.picker().disabled).toBe(true);
      expect(page.note().disabled).toBe(true);
      await act(async () => {
        old.select();
        old.note('A different command');
        page.session(viewer('viewer-one', 'rotated-before-commit'));
        page.admission(true);
        old.submit();
        old.submit();
        old.cancel();
      });
      expect(page.calls).toHaveLength(1);
      expect(page.events.closes).toBe(0);
      await page.submit(true);
      expect(page.calls).toHaveLength(2);
      expect(page.calls[1]!.data).toEqual(captured);
      expect(page.calls[1]!.csrf).toBe(page.calls[0]!.csrf);
      expect(page.note().value).toBe(captured.note);
      await page.settle(1, { ok: false, reason: 'unavailable' });
      expect(page.calls).toHaveLength(2); // Recovery is explicit, never automatic.
      const current = page.retained();
      await act(async () => current.cancel());
      expect(page.events.closes).toBe(1); // Cancel retires UI, without claiming to undo native effects.
      await act(async () => {
        old.select();
        old.note();
        old.submit();
        old.cancel();
        current.submit();
        current.cancel();
      });
      expect(page.calls).toHaveLength(2);
      expect(page.events.closes).toBe(1);
    });
});

test('Accepted recovery reloads only; a healthy repeated subject and deliberate terminal-refusal correction get fresh keys', async () => {
  await withForm(async (page) => {
    await page.render();
    await page.choose();
    await page.changeNote('Accepted occurrence');
    await page.submit();
    const first = page.calls[0]!.data;
    await page.settle(0, success);
    await page.reload(page.events, new Error('Reload unavailable'));
    expect(page.action().textContent).toBe(page.m.library_collection_reload());
    expect(page.host.querySelector('[role="alert"]')!.textContent).toBe(page.m.error_message());
    const accepted = page.retained();
    await act(async () => {
      accepted.select();
      accepted.note();
      page.session(viewer('viewer-one', 'rotated-token'));
      page.admission(true);
      accepted.submit();
      accepted.submit();
    });
    expect(page.events.reloads).toHaveLength(1);
    await page.submit(true);
    expect(page.calls).toHaveLength(1);
    expect(page.events.reloads).toHaveLength(2);
    await page.reload(page.events, undefined, 1);
    expect(page.events.closes).toBe(1);
    await page.render({ visible: false });
    await page.render();
    await page.choose();
    await page.submit();
    expect(page.calls[1]!.data.subjectId).toBe(first.subjectId);
    expect(page.calls[1]!.data.note).toBeNull();
    expect(page.calls[1]!.data.idempotencyKey).not.toBe(first.idempotencyKey);
    await page.settle(1, success);
    await page.reload(page.events, undefined, 2);
    expect(page.events.closes).toBe(2);
    await page.render({ visible: false });
    await page.render();
    await page.choose();
    await page.submit();
    await page.settle(2, { ok: false, reason: 'full' });
    expect(page.host.querySelector('[role="alert"]')!.textContent).toBe(page.m.library_collection_full());
    await page.choose(1);
    await page.changeNote('Deliberate correction');
    await page.submit();
    expect(page.calls[3]!.data.subjectId).toBe(subjects[1]!.id);
    expect(page.calls[3]!.data.note).toBe('Deliberate correction');
    expect(page.calls[3]!.data.idempotencyKey).not.toBe(page.calls[2]!.data.idempotencyKey);
    await page.settle(3, { ok: false, reason: 'conflict' });
    expect(page.host.querySelector('[role="alert"]')!.textContent).toBe(page.m.collection_save_conflict_help());
    await page.changeNote('Correct again');
    await page.submit();
    expect(page.calls).toHaveLength(4);
    await act(async () => {
      [...page.host.querySelectorAll('button')]
        .find((button) => button.textContent === page.m.collection_save_review_current())!
        .click();
    });
    await page.submit();
    expect(page.calls[4]!.data).toMatchObject({ subjectId: subjects[1]!.id, note: 'Correct again' });
    expect(page.calls[4]!.data.idempotencyKey).not.toBe(page.calls[3]!.data.idempotencyKey);
    await page.settle(4, success);
    await page.reload(page.events, undefined, 3);
    expect(page.events.closes).toBe(3);
  });
});
