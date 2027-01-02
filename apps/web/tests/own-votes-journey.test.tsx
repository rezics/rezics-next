import { awaitVisibleRead } from './support/await-visible-read';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { subjectSummary } from './factories/subjects';
import { afterAll, expect, mock, test } from 'bun:test';
import { act, createContext, useContext, useRef, useState } from 'react';
import type { OwnVoteEntry, OwnVotesPage } from '../src/ratings/own-votes/types';
import type { OwnVoteIntent } from '../src/ratings/own-votes/intent';
import type { OwnVoteCommandResult, OwnVotesRead } from '../src/ratings/own-votes/actions';
import type { OwnVoteReadback } from '../src/ratings/own-votes/readback';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const kernel = await import('../src/kernel/client');

const viewer = 'f6f6f6f6-f6f6-46f6-86f6-f6f6f6f6f6f6';
const terminal = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const target = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const question = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';
const secondTarget = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const secondQuestion = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/library/ratings' });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLButtonElement: window.HTMLButtonElement,
  ShadowRoot: window.ShadowRoot,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  FocusEvent: window.FocusEvent,
  scrollTo: () => undefined,
});
const start = await import('../.storybook/react-start');
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('../src/kernel/client', () => ({ ...kernel, configured: () => false }));
mock.module('../src/ratings/own-votes/actions', () => ({
  readOwnVotesForViewer: async () => ({
    state: 'unavailable',
    page: null,
    subject: null,
    cursor: null,
    locale: 'en',
    source: null,
  }),
  executeOwnVoteIntent: async () => ({ kind: 'rejected' }),
  voteReadbackForIntent: async () => ({ kind: 'unavailable' }),
}));
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider, useRouterState } =
  await import('@tanstack/react-router');
const { OwnVotesReturnProvider, useOwnVotesReturn, useOwnVotesReturnReceipt } =
  await import('../src/ratings/own-votes/return');
const { controlledReadTimers } = await import('./support/controlled-read-timers');
const { OwnVotesWorkspace } = await import('../src/ratings/own-votes/page');
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => (resolve = yes));
  return { promise, resolve };
}
function row(retired = false, sourceTarget = target, sourceQuestion = question): OwnVoteEntry {
  const path = `/v1/subjects/${sourceTarget}/ratings/${sourceQuestion}/vote`;
  return {
    targetId: sourceTarget,
    questionId: sourceQuestion,
    subject: subjectSummary({ id: terminal, label: { value: 'Kokoro', language: 'en' } }),
    subjectHref: `/v1/subjects/${target}`,
    question: {
      id: sourceQuestion,
      revision: 1,
      label: 'How much does this work stay with you?',
      grain: 'work',
      scale: { min: 0, max: 20, displayStep: 2 },
    },
    own: { audience: 'private', units: 0, revision: 1, at: '2026-10-01T00:00:00.000Z' },
    actions: retired
      ? { state: 'retired', reason: 'question_retired', clear: path, readback: path }
      : { state: 'editable', put: path, clear: path, readback: path },
  };
}

type Harness = {
  page: OwnVotesPage;
  state: OwnVotesRead['state'];
  cursor: string | null;
  setPage: (page: OwnVotesPage) => void;
  execute: (input: { data: OwnVoteIntent }) => Promise<OwnVoteCommandResult>;
  review: (input: { data: { intent: OwnVoteIntent; after: 'REVIEW' } }) => Promise<OwnVoteReadback>;
  refresh: () => Promise<unknown>;
};
type RefreshPlan = (input: {
  page: OwnVotesPage;
  replace: (page: OwnVotesPage, state?: OwnVotesRead['state']) => void;
}) => Promise<unknown>;
const Context = createContext<Harness | null>(null);
function RatingsScreen() {
  const value = useContext(Context)!;
  const heading = useRef<HTMLHeadingElement>(null);
  const historyKey = useRouterState({ select: (state) => state.location.state.key ?? '' });
  const receipt = useOwnVotesReturnReceipt(historyKey, value.cursor, 'en');
  const [outcome, setOutcome] = useState<OwnVotesReturnOutcome | null>(null);
  const owner = (): OwnVotesReturnOwner => ({
    visitKey: 'journey',
    responseVersion: 0,
    subject: viewer,
    cursor: value.cursor,
    locale: 'en',
    source: 'rating.own_votes_page/v1',
    admissionCurrent: () => true,
    eligible: () => true,
    canRead: () => true,
    validateResult: (result) => {
      if (
        !result ||
        typeof result !== 'object' ||
        !('data' in result) ||
        !('isSuccess' in result) ||
        result.isSuccess !== true
      )
        return null;
      const read = result.data as OwnVotesRead;
      return read.state === 'ready' && read.subject === viewer && read.cursor === value.cursor ? read : null;
    },
  });
  const returnVisit = useOwnVotesReturn({
    visitKey: 'journey',
    cursor: value.cursor,
    locale: 'en',
    owner,
    isCurrent: () => true,
    refresh: value.refresh,
    receipt,
    onResolved: (next) => setOutcome(next),
    onFocus: (next) => {
      if (next.kind === 'found') {
        const row = Array.from(document.querySelectorAll<HTMLElement>('[data-own-vote-target]')).find(
          (candidate) =>
            candidate.dataset.ownVoteTarget === next.pair.targetId &&
            candidate.dataset.ownVoteQuestion === next.pair.questionId,
        );
        row?.querySelector<HTMLButtonElement>('button[aria-pressed]')?.focus();
      } else heading.current?.focus();
    },
  });
  const returnState = returnVisit.pending ? (returnVisit.failed ? 'unavailable' : 'preparing') : value.state;
  return (
    <OwnVotesWorkspace
      state={returnState}
      page={returnVisit.pending || value.state !== 'ready' ? null : value.page}
      cursor={value.cursor}
      locale="en"
      isCurrent={() => true}
      onRefresh={returnVisit.refresh}
      onUpdatePage={(update) => value.setPage(update(value.page))}
      headingRef={heading}
      execute={value.execute}
      review={value.review}
      returnPending={returnVisit.pending && !returnVisit.failed}
      returnOutcome={outcome}
      onDeparturePair={returnVisit.inspect}
    />
  );
}

const rootRoute = createRootRoute({
  component: () => (
    <OwnVotesReturnProvider>
      <Outlet />
    </OwnVotesReturnProvider>
  ),
});
const ratingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/library/ratings',
  component: RatingsScreen,
});
const subjectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/subjects/$id/$slug',
  component: () => <p>Subject reader</p>,
});
const routeTree = rootRoute.addChildren([ratingsRoute, subjectRoute]);
// Route context is supplied outside the router so a return remount reads the current page value.
async function setup(
  initial: OwnVotesPage,
  execute: Harness['execute'],
  options: {
    state?: OwnVotesRead['state'];
    cursor?: string;
    review?: Harness['review'];
    recovered?: OwnVotesPage;
    refresh?: RefreshPlan;
  } = {},
) {
  const history = createMemoryHistory({ initialEntries: ['/library/ratings'] });
  const router = createRouter({ routeTree, history });
  await router.load();
  const outside = window.document.createElement('button');
  outside.textContent = 'Other page control';
  window.document.body.append(outside);
  const { hydrateRoot } = await import('react-dom/client');
  const { renderToString } = await import('react-dom/server');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const calls: OwnVoteIntent[] = [];
  const refreshCount = { value: 0 };
  const reviewCalls: OwnVoteIntent[] = [];
  let replace: (page: OwnVotesPage, state?: OwnVotesRead['state']) => void;
  const refreshCursors: Array<string | null> = [];
  function Provider() {
    const [page, setPage] = useState(initial);
    const [state, setState] = useState(options.state ?? 'ready');
    replace = (next, nextState = 'ready') => {
      setPage(next);
      setState(nextState);
    };
    const value: Harness = {
      page,
      state,
      cursor: options.cursor ?? null,
      setPage,
      execute: async ({ data }) => {
        calls.push(data);
        return execute({ data });
      },
      review: async (input) => {
        reviewCalls.push(input.data.intent);
        return options.review ? options.review(input) : { kind: 'unavailable' };
      },
      refresh: async () => {
        refreshCount.value += 1;
        refreshCursors.push(options.cursor ?? null);
        if (options.refresh) return options.refresh({ page, replace });
        const refreshed = options.recovered ?? page;
        replace(refreshed);
        return {
          isSuccess: true,
          data: {
            state: 'ready',
            page: refreshed,
            subject: viewer,
            cursor: options.cursor ?? null,
            locale: 'en',
            source: 'rating.own_votes_page/v1',
          } satisfies OwnVotesRead,
        };
      },
    };
    return (
      <Context.Provider value={value}>
        <RouterProvider router={router} />
      </Context.Provider>
    );
  }
  const previousLocale = getLocale();
  await setLocale('en', { reload: false });
  const tree = <Provider />;
  host.innerHTML = renderToString(tree);
  const root = hydrateRoot(host, tree);
  await act(async () => new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined))));
  return {
    host,
    outside,
    window,
    router,
    calls,
    refreshCount,
    refreshCursors,
    reviewCalls,
    replace: async (page: OwnVotesPage, state?: OwnVotesRead['state']) => {
      await act(async () => replace(page, state));
    },
    close: async () => {
      await act(async () => root.unmount());
      outside.remove();
      await setLocale(previousLocale, { reload: false });
    },
  };
}

async function click(view: Awaited<ReturnType<typeof setup>>, button: Element) {
  await act(async () =>
    button.dispatchEvent(new view.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })),
  );
}

async function back(view: Awaited<ReturnType<typeof setup>>) {
  await act(async () => {
    view.router.history.back();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await act(async () => new Promise((resolve) => view.window.requestAnimationFrame(() => resolve(undefined))));
}

afterAll(async () => {
  await window.happyDOM.close();
  restoreDomGlobals();
  mock.restore();
});

test('mounted journey keeps zero and original key, confirms exact readback, opens Subject and rereads on return', async () => {
  const original = row();
  original.own.units = 2;
  const page: OwnVotesPage = { viewer: { accountId: viewer }, votes: [original, row(false, secondTarget)], next: null };
  const view = await setup(page, async ({ data }) => ({
    kind: 'acknowledged',
    readback: {
      kind: 'current',
      audience: 'private',
      units: data.body?.units ?? -1,
      revision: 2,
      at: '2026-11-01T00:00:00.000Z',
    },
  }));
  try {
    expect(view.host.querySelector('[data-own-vote-pair]')!.textContent).toContain('2 / 20');
    expect(view.host.querySelectorAll('[data-own-vote-pair]')).toHaveLength(2);
    const inspect = [...view.host.querySelectorAll('button')].find(
      (button) => button.textContent === m.library_my_ratings_inspect(),
    )!;
    await click(view, inspect);
    const rows = view.host.querySelectorAll('[data-own-vote-pair]');
    expect(rows[0]!.querySelector('[data-slot="own-vote-editor"]')).not.toBeNull();
    expect(rows[1]!.querySelector('[data-slot="own-vote-editor"]')).toBeNull();
    expect(rows[0]!.querySelectorAll('time')).toHaveLength(1);
    expect(rows[0]!.textContent?.split(original.question.label)).toHaveLength(2);
    await click(
      view,
      [...view.host.querySelectorAll('button')].find((button) => button.textContent === m.library_my_ratings_edit())!,
    );
    const field = rows[0]!.querySelector<HTMLInputElement>('input')!;
    expect(view.window.document.activeElement).toBe(field);
    expect(field.getAttribute('step')).toBe('2');
    const submit = () =>
      act(async () => {
        field.form!.dispatchEvent(new view.window.Event('submit', { bubbles: true, cancelable: true }));
      });
    await submit();
    expect(view.calls).toHaveLength(0);
    await changeDraft(view, field, '3');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const errorId = field.getAttribute('aria-describedby')!.split(' ')[1]!;
    expect(view.window.document.getElementById(errorId)).not.toBeNull();
    await submit();
    expect(view.calls).toHaveLength(0);
    await changeDraft(view, field, '0');
    await submit();
    await act(async () => Promise.resolve());
    expect(view.calls).toHaveLength(1);
    expect(view.calls[0]).toMatchObject({
      targetId: target,
      questionId: question,
      path: `/v1/subjects/${target}/ratings/${question}/vote`,
      body: { units: 0 },
    });
    expect(rows[0]!.textContent).toContain('0 / 20');
    expect(view.host.textContent).toContain(m.library_my_ratings_saved());
    await click(
      view,
      [...view.host.querySelectorAll('a')].find((link) => link.textContent === 'Kokoro')!,
    );
    expect(view.host.textContent).toContain('Subject reader');
    await back(view);
    expect(view.refreshCount.value).toBe(1);
    expect(view.host.querySelector('[data-own-vote-return-status]')).not.toBeNull();
    expect(view.host.textContent).toContain(m.library_my_ratings_return_found());
    expect(view.window.document.activeElement).toBe(
      view.host.querySelector(
        `[data-own-vote-target="${target}"][data-own-vote-question="${question}"] button[aria-pressed]`,
      ),
    );
    expect(view.calls).toHaveLength(1);
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(
      view,
      [...view.host.querySelectorAll('a')].find((link) => link.textContent === 'Kokoro')!,
    );
    await back(view);
    expect(view.refreshCount.value).toBe(2);
    expect(view.host.textContent).toContain(m.library_my_ratings_return_found());
  } finally {
    await view.close();
  }
});

test('the single departure decision preserves a dirty editor on Stay and retires it only on eligible Leave', async () => {
  const view = await setup(pageOf(row()), async () => ({ kind: 'uncertain' }));
  try {
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(view, button(view, m.library_my_ratings_edit()));
    const input = view.host.querySelector<HTMLInputElement>('input');
    if (!input) throw new Error('Expected the selected answer editor');
    await changeDraft(view, input, '2');
    const subjectLink = [...view.host.querySelectorAll('a')].find((link) => link.textContent?.trim() === 'Kokoro');
    if (!subjectLink) throw new Error('Expected the admitted Subject return link');

    await click(view, subjectLink);
    expect(view.window.document.body.textContent).toContain(m.library_my_ratings_departure_title());
    await click(view, dialogButton(view, m.library_my_ratings_stay()));
    expect(view.router.state.location.pathname).toBe('/library/ratings');
    expect((view.host.querySelector('input') as HTMLInputElement | null)?.value).toBe('2');
    expect(button(view, m.library_my_ratings_save())).toBeDefined();

    const currentSubjectLink = [...view.host.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === 'Kokoro',
    );
    if (!currentSubjectLink) throw new Error('Expected the current Subject return link');
    await click(view, currentSubjectLink);
    expect(view.window.document.body.textContent).toContain(m.library_my_ratings_departure_title());
    await click(view, dialogButton(view, m.library_my_ratings_leave()));
    expect(view.router.state.location.pathname).not.toBe('/library/ratings');
    expect(view.host.querySelector('input')).toBeNull();
    expect(view.host.textContent).toContain('Subject reader');

    await back(view);
    expect(view.refreshCount.value).toBe(1);
    expect(view.host.textContent).toContain(m.library_my_ratings_return_found());
    expect(view.host.querySelector('input')).toBeNull();
    expect(button(view, m.library_my_ratings_edit())).toBeUndefined();
  } finally {
    await view.close();
  }
});

const dialogButton = (view: Awaited<ReturnType<typeof setup>>, label: string) =>
  [...view.window.document.body.querySelectorAll('button')].find((item) => item.textContent === label)!;
const inspectAt = (view: Awaited<ReturnType<typeof setup>>, index: number) =>
  view.host.querySelectorAll<HTMLButtonElement>('[data-own-vote-pair] button[aria-pressed]')[index]!;
async function changeDraft(view: Awaited<ReturnType<typeof setup>>, input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new view.window.Event('change', { bubbles: true }));
  });
}

test('same-row Inspect preserves every draft; another exact pair shares Stay/discard and keeps the first request', async () => {
  for (const value of [null, '0', '2', '', '3']) {
    const requested = row(false, target, secondQuestion);
    requested.question.scale = { min: 0, max: 4, displayStep: 1 };
    const page = { ...pageOf(row()), votes: [row(), requested, row(false, secondTarget)] };
    const view = await setup(page, async () => ({ kind: 'uncertain' }));
    try {
      await click(view, inspectAt(view, 0));
      let input: HTMLInputElement | null = null;
      if (value !== null) {
        await click(view, button(view, m.library_my_ratings_edit()));
        input = view.host.querySelector<HTMLInputElement>('input')!;
        await changeDraft(view, input, value);
      }
      await click(view, inspectAt(view, 0));
      expect(view.host.querySelector('input')).toBe(input);
      expect(input?.value ?? null).toBe(value);
      if (input) expect(view.window.document.activeElement).toBe(input);
      expect(view.window.document.querySelector('[role="alertdialog"]')).toBeNull();
      await click(view, inspectAt(view, 1));
      if (value !== null && value !== '0') {
        expect(view.host.querySelector('input')).toBe(input);
        await click(view, dialogButton(view, m.library_my_ratings_stay()));
        await act(async () => new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined))));
        expect(input!.value).toBe(value);
        expect(view.host.querySelector('[data-selected]')?.getAttribute('data-own-vote-question')).toBe(question);
        expect(view.window.document.activeElement).toBe(input);
        await click(view, inspectAt(view, 1));
        await click(view, inspectAt(view, 2));
        expect(view.window.document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
        await click(view, dialogButton(view, m.library_my_ratings_leave()));
      }
      const selected = view.host.querySelector('[data-selected]');
      expect(selected?.getAttribute('data-own-vote-target')).toBe(target);
      expect(selected?.getAttribute('data-own-vote-question')).toBe(secondQuestion);
      expect(view.window.document.activeElement).toBe(inspectAt(view, 1));
      await click(view, button(view, m.library_my_ratings_edit()));
      expect(view.host.querySelector('input')?.getAttribute('max')).toBe('4');
      expect(view.host.querySelector('input')?.getAttribute('step')).toBe('1');
      expect(view.calls).toHaveLength(0);
      expect(view.refreshCount.value).toBe(0);
    } finally {
      await view.close();
    }
  }
});

test('failed return stays unavailable until the user retries the same page', async () => {
  const page = pageOf(row());
  let attempts = 0;
  const view = await setup(page, async () => ({ kind: 'uncertain' }), {
    refresh: async ({ replace }) => {
      attempts += 1;
      if (attempts === 1) return { isSuccess: false };
      replace(page);
      return {
        isSuccess: true,
        data: { state: 'ready', page, subject: viewer, cursor: null, locale: 'en', source: 'rating.own_votes_page/v1' },
      };
    },
  });
  try {
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(
      view,
      [...view.host.querySelectorAll('a')].find((link) => link.textContent === 'Kokoro')!,
    );
    await back(view);
    await act(async () => new Promise((resolve) => view.window.requestAnimationFrame(() => resolve(undefined))));
    expect(view.refreshCount.value).toBe(1);
    expect(view.host.textContent).toContain(m.library_my_ratings_unavailable());
    expect(view.host.textContent).toContain(m.library_my_ratings_unavailable());
    expect(view.host.textContent).not.toContain(m.library_my_ratings_sparse());
    await click(view, button(view, m.library_my_ratings_retry_page()));
    await act(async () => new Promise((resolve) => view.window.requestAnimationFrame(() => resolve(undefined))));
    expect(view.refreshCount.value).toBe(2);
    expect(view.host.textContent).toContain(m.library_my_ratings_return_found());
    expect(view.calls).toHaveLength(0);
  } finally {
    await view.close();
  }
});

test('a missing original pair is reported on the admitted sparse page without scanning its continuation', async () => {
  const first = pageOf(row());
  const sparse: OwnVotesPage = { viewer: { accountId: viewer }, votes: [], next: 'opaque-next/+sealed=' };
  const pending = deferred<unknown>();
  const view = await setup(first, async () => ({ kind: 'uncertain' }), {
    refresh: async ({ replace }) => {
      const result = await pending.promise;
      replace(sparse);
      return result;
    },
  });
  try {
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(
      view,
      [...view.host.querySelectorAll('a')].find((link) => link.textContent === 'Kokoro')!,
    );
    await back(view);
    view.outside.focus();
    pending.resolve({
      isSuccess: true,
      data: {
        state: 'ready',
        page: sparse,
        subject: viewer,
        cursor: null,
        locale: 'en',
        source: 'rating.own_votes_page/v1',
      },
    });
    await act(async () => pending.promise);
    await act(async () => new Promise((resolve) => view.window.requestAnimationFrame(() => resolve(undefined))));
    expect(view.host.textContent).toContain(m.library_my_ratings_return_missing());
    expect(view.host.textContent).toContain(m.library_my_ratings_sparse());
    expect(view.host.querySelector('a[href*="cursor"]')?.getAttribute('href')).toContain(
      encodeURIComponent(sparse.next!),
    );
    expect(view.refreshCount.value).toBe(1);
    expect(view.window.document.activeElement).toBe(view.outside);
  } finally {
    await view.close();
  }
});

test('retired journey confirms Clear, treats readback 404 as cleared and preserves continuation', async () => {
  const page: OwnVotesPage = { viewer: { accountId: viewer }, votes: [row(true)], next: 'opaque-next' };
  const view = await setup(page, async () => ({ kind: 'acknowledged', readback: { kind: 'cleared' } }));
  try {
    expect(view.host.textContent).toContain(m.library_my_ratings_clear_only());
    await click(view, button(view, m.library_my_ratings_view()));
    await click(
      view,
      [...view.host.querySelectorAll('button')].find((button) => button.textContent === m.library_my_ratings_clear())!,
    );
    const confirm = [...view.window.document.body.querySelectorAll('button')].find(
      (button) => button.textContent === m.library_my_ratings_confirm_clear(),
    )!;
    await click(view, confirm);
    await act(async () => Promise.resolve());
    expect(view.calls[0]).toMatchObject({ method: 'DELETE', targetId: target, questionId: question });
    expect(view.host.textContent).toContain(m.library_my_ratings_cleared());
    expect(view.host.textContent).not.toContain(m.library_my_ratings_sparse());
    expect(view.host.querySelector('a[href*="cursor"]')?.getAttribute('href')).toContain(
      encodeURIComponent('opaque-next'),
    );
  } finally {
    await view.close();
  }
});

test('a conflicting edit retains the draft when its original answer disappeared', async () => {
  const view = await setup(pageOf(row()), async () => ({ kind: 'conflict' }), {
    review: async () => ({ kind: 'missing' }),
  });
  try {
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(view, button(view, m.library_my_ratings_edit()));
    await changeDraft(view, view.host.querySelector('input')!, '2');
    const clock = controlledReadTimers(75);
    try {
      await click(view, button(view, m.library_my_ratings_save()));
      await clock.fireNext();
    } finally {
      clock.restore();
    }
    expect(view.reviewCalls).toEqual([view.calls[0]!]);
    expect(view.host.textContent).toContain(m.library_my_ratings_review_missing());
    expect(view.host.textContent).toContain(m.library_my_ratings_unsaved() + ' · 2');
    expect(button(view, m.library_my_ratings_save())).toBeUndefined();
    await click(view, button(view, m.library_my_ratings_cancel()));
    expect(view.host.querySelector('[data-own-vote-target]')).toBeNull();
    expect(view.calls).toHaveLength(1);
    expect(view.host.textContent).not.toContain(m.library_my_ratings_cleared());
  } finally {
    await view.close();
  }
});

test('a stale clear reloads only the selected vote and needs fresh confirmation before removal', async () => {
  const newer = { ...row().own, revision: 8, audience: 'public' as const };
  const view = await setup(
    pageOf(row(true)),
    async ({ data }) =>
      data.method === 'DELETE' && data.query.expectedRevision === newer.revision
        ? { kind: 'acknowledged', readback: { kind: 'cleared' } }
        : { kind: 'conflict' },
    { review: async () => ({ kind: 'current', ...newer }) },
  );
  const confirm = async () => {
    await click(view, button(view, m.library_my_ratings_clear()));
    const action = [...view.window.document.body.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === m.library_my_ratings_confirm_clear(),
    )!;
    await click(view, action);
  };
  try {
    await click(view, button(view, m.library_my_ratings_view()));
    const clock = controlledReadTimers(75);
    try {
      await confirm();
      expect(view.host.textContent).toContain(m.rating_conflict_notice());
      expect(view.host.textContent).not.toContain(m.subject_rating_control_retry_clear());
      expect(view.reviewCalls).toHaveLength(0);
      await clock.fireNext();
    } finally {
      clock.restore();
    }
    expect(view.host.textContent).toContain(m.rating_conflict_notice());
    expect(view.reviewCalls).toEqual([view.calls[0]!]);
    expect(view.calls).toHaveLength(1);
    expect(view.host.textContent).toContain(m.library_visibility_public());
    await confirm();
    expect(view.calls.map((call) => call.method === 'DELETE' && call.query.expectedRevision)).toEqual([1, 8]);
    expect(view.calls[1]!.key).not.toBe(view.calls[0]!.key);
    expect(view.host.textContent).toContain(m.library_my_ratings_cleared());
  } finally {
    await view.close();
  }
});

test('confirmed rating clear recovers focus without moving a user who has already focused elsewhere', async () => {
  for (const moveOutside of [false, true]) {
    const reply = deferred<OwnVoteCommandResult>();
    const view = await setup(pageOf(row()), () => reply.promise);
    try {
      await click(view, button(view, m.library_my_ratings_inspect()));
      await click(view, button(view, m.library_my_ratings_clear()));
      const confirm = [...view.window.document.body.querySelectorAll('button')].find(
        (candidate) => candidate.textContent === m.library_my_ratings_confirm_clear(),
      )!;
      confirm.focus();
      await click(view, confirm);
      expect(view.calls).toHaveLength(1);
      // Pressing the confirmation closes the dialog; focus either returned to the selected row or left the removed dialog on body.
      if (moveOutside) view.outside.focus();
      await act(async () => reply.resolve({ kind: 'acknowledged', readback: { kind: 'cleared' } }));
      expect(view.host.querySelector('[data-own-vote-target]')).toBeNull();
      const status = [...view.host.querySelectorAll('[role="status"]')].find(
        (node) => node.textContent === m.library_my_ratings_cleared(),
      );
      expect(status).toBeDefined();
      expect(view.window.document.activeElement === (moveOutside ? view.outside : status)).toBe(true);
    } finally {
      await view.close();
    }
  }
});

const button = (view: Awaited<ReturnType<typeof setup>>, label: string) =>
  [...view.host.querySelectorAll('button')].find((item) => item.textContent === label)!;
const pageOf = (entry: OwnVoteEntry): OwnVotesPage => ({ viewer: { accountId: viewer }, votes: [entry], next: null });
const readOnly = (entry = row()): OwnVoteEntry => ({
  ...entry,
  actions: { state: 'unavailable', reason: 'read_only' },
});

test('read-only zero and nonzero answers keep their original meaning and Subject navigation without command actions', async () => {
  for (const units of [0, 6]) {
    const original = readOnly({ ...row(), own: { ...row().own, units } });
    const view = await setup(pageOf(original), async () => {
      throw new Error('No command admitted');
    });
    try {
      await click(view, button(view, m.library_my_ratings_view()));
      expect(view.host.textContent).toContain(m.library_my_ratings_read_only());
      expect(view.host.textContent).toContain(`${units} / 20`);
      expect(view.host.textContent).toContain(original.question.label);
      const selected = view.host.querySelector('[data-selected]')!;
      expect(selected.getAttribute('data-own-vote-target')).toBe(target);
      expect(selected.getAttribute('data-own-vote-question')).toBe(question);
      expect(view.host.querySelector('time')?.getAttribute('datetime')).toBe(original.own.at);
      expect(view.host.querySelector('a')?.getAttribute('href')).toContain(terminal);
      for (const label of [
        m.library_my_ratings_edit(),
        m.library_my_ratings_clear(),
        m.library_my_ratings_review_original(),
      ])
        expect(button(view, label)).toBeUndefined();
      expect(view.calls).toHaveLength(0);
    } finally {
      await view.close();
    }
  }
});

test('replacement advice retires drafts, delayed commands and delayed exact readback; fresh edit requires selection', async () => {
  for (const delayed of ['draft', 'command', 'review']) {
    let resolve!: () => void;
    const pending = new Promise<void>((done) => {
      resolve = done;
    });
    const current: OwnVoteReadback = { kind: 'current', audience: 'private', units: 8, revision: 2, at: row().own.at };
    const view = await setup(
      pageOf(row()),
      async () => {
        if (delayed === 'command') {
          await pending;
          return { kind: 'acknowledged', readback: current };
        }
        return { kind: 'uncertain' };
      },
      {
        review: async () => {
          await pending;
          return current;
        },
      },
    );
    try {
      await click(view, button(view, m.library_my_ratings_inspect()));
      await click(view, button(view, m.library_my_ratings_edit()));
      await changeDraft(view, view.host.querySelector('input')!, '8');
      if (delayed !== 'draft') await click(view, button(view, m.library_my_ratings_save()));
      if (delayed === 'review') await awaitVisibleRead(() => view.reviewCalls.length === 1);
      await view.replace(pageOf(readOnly()));
      expect(view.host.querySelector('input')).toBeNull();
      await click(view, button(view, m.library_my_ratings_view()));
      expect(view.host.textContent).toContain(m.library_my_ratings_read_only());
      await act(async () => resolve());
      expect(view.host.textContent).not.toContain('8 / 20');
      expect(view.host.textContent).not.toContain(m.library_my_ratings_saved());
      await view.replace(pageOf(row()));
      expect(button(view, m.library_my_ratings_edit())).toBeUndefined();
      await click(view, button(view, m.library_my_ratings_inspect()));
      expect(button(view, m.library_my_ratings_edit())).toBeDefined();
      expect(view.calls).toHaveLength(delayed === 'draft' ? 0 : 1);
    } finally {
      await view.close();
    }
  }
});

test('a matching newer exact read leaves an uncertain original intent available for explicit identical replay', async () => {
  const page = { ...pageOf(row()), votes: [row(), row(false, secondTarget)] };
  const view = await setup(page, async () => ({ kind: 'uncertain' }), {
    review: async () => ({ kind: 'current', audience: 'private', units: 2, revision: 9, at: row().own.at }),
  });
  try {
    await click(view, button(view, m.library_my_ratings_inspect()));
    await click(view, button(view, m.library_my_ratings_edit()));
    await changeDraft(view, view.host.querySelector('input')!, '2');
    await click(view, button(view, m.library_my_ratings_save()));
    await awaitVisibleRead(() => view.host.textContent?.includes(m.subject_rating_control_read_separate()) === true);
    expect(view.reviewCalls).toHaveLength(1);
    expect(inspectAt(view, 1).disabled).toBe(true);
    await click(view, inspectAt(view, 1));
    expect(view.host.querySelector('[data-selected]')?.getAttribute('data-own-vote-target')).toBe(target);
    expect(view.calls).toHaveLength(1);
    expect(view.host.textContent).toContain(m.subject_rating_control_uncertain());
    expect(view.host.textContent).not.toContain(m.library_my_ratings_saved());
    expect(button(view, m.subject_rating_control_retry_save()).closest('[data-slot="own-vote-editor"]')).not.toBeNull();
    await click(view, button(view, m.subject_rating_control_retry_save()));
    expect(view.calls).toHaveLength(2);
    expect(view.calls[1]).toBe(view.calls[0]);
    expect(view.reviewCalls[0]).toBe(view.calls[0]);
  } finally {
    await view.close();
  }
});

test('dependency recovery retries the identical cursor and keeps concealed continuation, empty and revoked outcomes distinct', async () => {
  const cursor = 'sealed/+opaque=';
  const sparse: OwnVotesPage = { viewer: { accountId: viewer }, votes: [], next: 'next/+sealed=' };
  const view = await setup(pageOf(row()), async () => ({ kind: 'uncertain' }), {
    state: 'unavailable',
    cursor,
    recovered: sparse,
  });
  try {
    expect(view.host.textContent).toContain(m.library_my_ratings_unavailable());
    expect(view.host.querySelectorAll('[data-own-vote-pair]')).toHaveLength(0);
    await click(view, button(view, m.library_my_ratings_retry_page()));
    expect(view.refreshCursors).toEqual([cursor]);
    expect(view.host.textContent).toContain(m.library_my_ratings_sparse());
    expect(view.host.querySelector('a[href*="cursor"]')?.getAttribute('href')).toContain(
      encodeURIComponent(sparse.next!),
    );
    await view.replace({ ...sparse, next: null });
    expect(view.host.textContent).toContain(m.library_my_ratings_empty());
    await view.replace(pageOf(row()), 'denied');
    expect(view.host.textContent).toContain(m.library_my_ratings_denied());
    expect(view.host.textContent).not.toContain(m.library_my_ratings_empty());
    expect(view.host.querySelectorAll('a')).toHaveLength(0);
    await view.replace(pageOf(row()), 'signed-out');
    expect(view.host.textContent).toContain(m.library_my_ratings_signed_out());
  } finally {
    await view.close();
  }
});
