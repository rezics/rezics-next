import { LibraryApplicationBoundary } from '../src/session/library-application';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, StrictMode, type ComponentProps, type ReactNode } from 'react';
import * as start from '../.storybook/react-start';
import type { CopiesCurrentRead, CopyDetailCurrentRead, CopySubjectCurrentRead } from '../src/library/copies-actions';
import type { CopyWriteResult } from '../src/library/copies-read';

// UNRUN. Composed default workflows with actual QueryClient notifications and retained
// presenter/DOM callbacks. Native, browser, visual and broader acceptance proof is deferred.
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library/copies' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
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
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@rezics/ui/responsive-dialog', () => ({
  ResponsiveDialog: ({ children, open }: { children: ReactNode; open: boolean }) =>
    open ? <div role="dialog">{children}</div> : null,
}));
mock.module('@rezics/ui/menu', () => ({
  Menu: ({ entries }: { entries: { label: string; onSelect?: () => void }[] }) => (
    <>
      {entries.map((entry) => (
        <button key={entry.label} onClick={entry.onSelect}>
          {entry.label}
        </button>
      ))}
    </>
  ),
}));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createRouter, createRootRoute, createMemoryHistory, RouterContextProvider } =
  await import('@tanstack/react-router');
const copies = await import('../src/library/copies-actions');
const copiesPresenter = await import('../src/library/copies-page');
const notices = await import('../src/library/copies-undo');
const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { CopiesCurrent } = await import('../src/library/copies-current');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
setLocale('en', { reload: false });
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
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
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const viewer = (subject: string, csrfToken = `actual-${subject}`) => ({ state: 'signed-in', subject, csrfToken });
const copyResponse = (subject: string, cursor: string | null = 'signed+/cursor=='): CopiesCurrentRead => ({
  sessionSubject: subject,
  requested: { subjectId: id(10), kind: null, status: null, cursor, locale: 'en' },
  page: {
    signedIn: true,
    requestedCursor: cursor,
    subjectId: id(10),
    next: `next-${subject}`,
    addKey: id(80),
    csrfToken: `loader-${subject}`,
    profile: { kinds: [{ id: 'print', label: 'Print', statuses: [{ id: 'shelf', label: 'Shelf' }] }] },
    copies: [
      {
        id: id(1),
        revision: 7,
        status: 'shelf',
        kind: 'print',
        location: null,
        source: null,
        acquiredOn: null,
        disposedOn: null,
        note: `Private ${subject}`,
        idempotencyKey: id(81),
        statusEditing: { state: 'unavailable' },
        subject: { id: id(10), type: 'Book', types: ['Book'], label: `Edition ${subject}`, cover: null },
      },
    ],
  },
});
function props<T>(node: Element): T {
  return Object.entries(node).find(([key]) => key.startsWith('__reactProps$'))![1] as T;
}
const tick = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
function click(host: ParentNode, text: string) {
  const node = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === text);
  expect(node).toBeDefined();
  return act(async () => node!.click());
}

test('Copies retains no A read/editor/Undo authority across pre-commit cache ABA and keeps bounded B recovery and exact uncertain edits', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const lifetime = viewerExposureLifetime(client);
  const release = lifetime.subscribe(() => {});
  function observe(subject: string, token?: string) {
    client.setQueryData(['session'], viewer(subject, token));
    const current = lifetime.getSnapshot();
    if (current.state !== 'signed-in') throw new Error('Missing viewer observation');
    client.setQueryData(viewerExposureQuery(current.observation).queryKey, { subject, admitted: ['personal_library'] });
  }
  observe('A');
  const lists: ReturnType<typeof deferred<CopiesCurrentRead>>[] = [];
  const details: ReturnType<typeof deferred<CopyDetailCurrentRead>>[] = [];
  const subjects: ReturnType<typeof deferred<CopySubjectCurrentRead>>[] = [];
  const writes: {
    input: Parameters<typeof copies.updateCopy>[0];
    work: ReturnType<typeof deferred<CopyWriteResult>>;
  }[] = [];
  let page!: ComponentProps<typeof copiesPresenter.CopiesPage>;
  let undo!: ComponentProps<typeof notices.UndoNotice>['restore'];
  const OriginalPage = copiesPresenter.CopiesPage;
  const OriginalNotice = notices.UndoNotice;
  const spies = [
    spyOn(copiesPresenter, 'CopiesPage').mockImplementation((input) => {
      page = input;
      return <OriginalPage {...input} />;
    }),
    spyOn(notices, 'UndoNotice').mockImplementation((input) => {
      undo = input.restore;
      return <OriginalNotice {...input} />;
    }),
    spyOn(copies, 'readCopiesCurrent').mockImplementation(() => {
      const work = deferred<CopiesCurrentRead>();
      lists.push(work);
      return work.promise;
    }),
    spyOn(copies, 'readCopyDetailCurrent').mockImplementation(() => {
      const work = deferred<CopyDetailCurrentRead>();
      details.push(work);
      return work.promise;
    }),
    spyOn(copies, 'readCopySubjectCurrent').mockImplementation(() => {
      const work = deferred<CopySubjectCurrentRead>();
      subjects.push(work);
      return work.promise;
    }),
    spyOn(copies, 'updateCopy').mockImplementation((input) => {
      const work = deferred<CopyWriteResult>();
      writes.push({ input, work });
      return work.promise;
    }),
    spyOn(copies, 'deleteCopy').mockResolvedValue({ ok: true, undo: { deletionId: id(100), revision: 8 } }),
    spyOn(copies, 'undoCopy').mockResolvedValue({ ok: false, reason: 'unavailable' }),
  ];
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/en/library/copies'] }),
  });
  const tree = () => (
    <StrictMode>
      <QueryClientProvider client={client}>
        <LibraryApplicationBoundary>
          <RouterContextProvider router={router}>
            <CopiesCurrent initial={initial} search={{ subjectId: id(10), cursor: 'signed+/cursor==' }} locale="en" />
          </RouterContextProvider>
        </LibraryApplicationBoundary>
      </QueryClientProvider>
    </StrictMode>
  );
  let initial = copyResponse('A');
  try {
    await act(async () => root.render(tree()));
    await tick();
    expect(lists).toHaveLength(0); // One loader hydration, no duplicate first-page read.
    const a = page.originating!;
    const firstRead = client.getQueryCache().find({ queryKey: ['copies-current'], type: 'active' })!.options
      .queryFn as () => Promise<unknown>;
    const lateDetail = a.readDetail(id(1));
    const lateSubject = a.readSubject(id(10));
    await click(host, m.library_copy_edit());
    await act(async () =>
      details.at(-1)!.resolve({
        sessionSubject: 'A',
        requested: initial.requested,
        id: id(1),
        result: { ok: true, copy: initial.page.copies[0]! },
      }),
    );
    await click(host, m.library_copy_delete());
    await click(host, m.library_copy_delete_confirm());
    const oldUndo = undo;
    const next = host.querySelector<HTMLAnchorElement>('a[href*="next-A"]')!;
    await act(async () => {
      observe('B');
      observe('A'); // Same final value; no React commit between observations.
      expect(a.isCurrent()).toBe(false);
      expect(a.headers()).toBeNull();
      const event = new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      next.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(router.history.location.href).toBe('/en/library/copies');
      const beforeRead = lists.length;
      await expect(firstRead()).rejects.toThrow();
      expect(lists).toHaveLength(beforeRead);
      expect(await a.readDetail(id(1))).toEqual({ ok: false, reason: 'unavailable' });
      expect(await a.readSubject(id(10))).toEqual({ state: 'unavailable' });
      expect(await oldUndo(id(101))).toBe(false);
    });
    expect(details).toHaveLength(2);
    expect(subjects).toHaveLength(1);
    expect(copies.undoCopy).not.toHaveBeenCalled();
    await act(async () => {
      details[0]!.resolve({
        sessionSubject: 'A',
        requested: initial.requested,
        id: id(1),
        result: { ok: true, copy: initial.page.copies[0]! },
      });
      subjects[0]!.resolve({
        sessionSubject: 'A',
        requested: initial.requested,
        id: id(10),
        result: { state: 'unsupported' },
      });
    });
    expect(await lateDetail).toEqual({ ok: false, reason: 'unavailable' });
    expect(await lateSubject).toEqual({ state: 'unavailable' });
    await act(async () => observe('B'));
    await tick();
    await act(async () => lists.at(-1)!.resolve(copyResponse('B')));
    await tick();
    expect(host.textContent).toContain('Private B');
    expect(host.textContent).not.toContain('Private A');
    await click(host, m.library_copy_edit());
    await act(async () =>
      details.at(-1)!.resolve({
        sessionSubject: 'B',
        requested: initial.requested,
        id: id(1),
        result: { ok: true, copy: copyResponse('B').page.copies[0]! },
      }),
    );
    const submit = () =>
      act(async () => {
        host.querySelector('[role="dialog"] form')!.dispatchEvent(
          new window.Event('submit', { bubbles: true, cancelable: true }),
        );
      });
    await submit();
    await act(async () => writes[0]!.work.reject(new Error('Uncertain B')));
    const original = structuredClone(writes[0]!.input.data);
    await click(host.querySelector('[role="dialog"]')!, m.library_copy_more());
    const note = host.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea[name="note"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
        note,
        'Edited after uncertainty',
      );
      note.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      expect(note.value).toBe('Edited after uncertainty');
      observe('B', 'rotated-B');
      initial = copyResponse('B');
      root.render(tree());
    });
    await submit();
    expect(writes[1]!.input.data).toEqual(original);
    expect(new Headers(writes[1]!.input.headers).get('x-csrf-token')).toBe('actual-B');
    await act(async () => writes[1]!.work.resolve({ ok: false, reason: 'conflict' }));
    const retained = page.originating!;
    await act(async () => {
      const query = client.getQueryCache().find({ queryKey: ['copies-current'], type: 'active' })!;
      const retainedData = query.state.data;
      query.setState({ status: 'pending', data: undefined });
      expect(retained.isCurrent()).toBe(false);
      query.setState({ status: 'error', error: new Error('Retained data error') });
      expect(retained.headers()).toBeNull();
      query.setState({ status: 'success', error: null, data: retainedData });
      expect(retained.isCurrent()).toBe(false);
    });
    expect(host.textContent).not.toContain('Private B');
    const retryRead = props<{ onClick: () => void }>(
      [...host.querySelectorAll('button')].find((button) => button.textContent === m.subject_view_retry())!,
    ).onClick;
    await click(host, m.subject_view_retry());
    await act(async () => lists.at(-1)!.resolve(copyResponse('B')));
    await tick();
    expect(host.textContent).toContain('Private B');
    await act(async () => {
      observe('C');
      const count = lists.length;
      retryRead();
      expect(lists).toHaveLength(count);
    });
  } finally {
    await act(async () => root.unmount());
    release();
    client.clear();
    host.remove();
    spies.forEach((spy) => spy.mockRestore());
  }
});
