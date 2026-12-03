import type { ConsoleMessage, Locator, Page, Request, Response } from 'playwright';
import { expect } from 'playwright/test';
import {
  describeThreadTapError,
  observeThreadRowInput,
  type ThreadRowActivate,
  type ThreadRowActivationPhase,
  type ThreadTapFailure,
} from './question-thread-tap-observation.ts';

const maxContinuations = 6;
const boardWindowTimeout = 15_000;

export function canonicalQuestionUrl(href: string) {
  const url = new URL(href);
  url.searchParams.sort();
  return url.href;
}

function withoutCursor(url: URL) {
  const window = new URL(url);
  window.searchParams.delete('cursor');
  return canonicalQuestionUrl(window.href);
}

export type AnsweredWindowGap = {
  phase: 'initial' | 'timeout';
  window: number;
  cursorPresent: boolean;
  urlCurrent: boolean;
  hydrated: boolean;
  filterCurrent: boolean;
  memberReady: boolean | null;
  rows: number;
  exactRows: number;
  visibleTitleLinks: number;
  visibleNextLinks: number;
  empty: boolean;
  restart: boolean;
};

/** Follow the mounted Next controls used by the routed Answered story, including sparse pages. */
export async function findAnsweredThread(
  page: Page,
  thread: { id: string; title: string },
  activate: (locator: Locator) => Promise<void>,
  stage: (operation: string) => void,
  options: { member?: boolean; recordGap?: (gap: AnsweredWindowGap) => void } = {},
) {
  const questions = page.getByRole('region', { name: 'Questions', exact: true });
  const answered = questions.getByRole('link', { name: 'Answered', exact: true });
  const row = questions.locator(`[data-thread-id="${thread.id}"]`);
  const result = row.getByRole('link', { name: thread.title, exact: true });
  const next = questions.getByRole('link', { name: 'Next page', exact: true });
  const hydrated = page.locator('html[data-hydrated]');
  const currentFilter = answered.and(page.locator('[aria-current="page"]')).filter({ visible: true });
  const memberStart = options.member
    ? page
        .locator('[data-slot="create-thread"]')
        .and(page.getByRole('link', { name: 'Start a new thread', exact: true }))
        .filter({ visible: true })
    : undefined;
  const visibleResult = result.filter({ visible: true });
  const visibleNext = next.filter({ visible: true });
  const expectAnswered = () =>
    expect(answered).toHaveAttribute('aria-current', 'page', { timeout: boardWindowTimeout });

  stage('answered-filter-admission');
  const original = new URL(page.url());
  const firstWindow = new URL(original);
  firstWindow.searchParams.delete('cursor');
  firstWindow.searchParams.set('questionStatus', 'answered');
  firstWindow.hash = '';
  const firstHref = await answered.getAttribute('href');
  const filterWindow = canonicalQuestionUrl(firstWindow.href);
  if (!firstHref || canonicalQuestionUrl(new URL(firstHref, original).href) !== filterWindow)
    throw new Error('The Answered filter did not retain the original Board address');
  await activate(answered);
  await page.waitForURL((url) => canonicalQuestionUrl(url.href) === filterWindow);
  await expectAnswered();

  const visited = new Set([filterWindow]);
  let expectedWindow = filterWindow;
  for (;;) {
    stage('answered-window-ready');
    const readWindow = async () => ({
      urlCurrent: canonicalQuestionUrl(page.url()) === expectedWindow,
      hydrated: (await hydrated.count()) === 1,
      filterCurrent: (await currentFilter.count()) === 1,
      memberReady: memberStart ? (await memberStart.count()) === 1 : null,
      exactRows: await row.count(),
      visibleTitleLinks: await visibleResult.count(),
      visibleNextLinks: await visibleNext.count(),
    });
    type Window = Awaited<ReturnType<typeof readWindow>>;
    const canAct = (state: Window) =>
      state.urlCurrent &&
      state.hydrated &&
      state.filterCurrent &&
      state.memberReady !== false &&
      ((state.exactRows === 1 && state.visibleTitleLinks === 1) ||
        (state.exactRows === 0 && state.visibleNextLinks === 1));

    let state = await readWindow();
    const retainGap = async (phase: AnsweredWindowGap['phase']) => {
      if (!options.recordGap) return;
      options.recordGap({
        ...state,
        phase,
        window: visited.size,
        cursorPresent: new URL(expectedWindow).searchParams.has('cursor'),
        rows: await questions.locator('[data-thread-id]').count(),
        empty: (await questions.locator('[data-slot="board-feed-empty"]').filter({ visible: true }).count()) > 0,
        restart: (await questions.locator('[data-slot="board-reading-restart"]').filter({ visible: true }).count()) > 0,
      });
    };
    if (!canAct(state)) {
      await retainGap('initial');
      try {
        // The transferred markup can select Answered before hydration admits the current feed.
        await expect
          .poll(
            async () => {
              state = await readWindow();
              return canAct(state);
            },
            { timeout: boardWindowTimeout },
          )
          .toBe(true);
      } catch (cause) {
        await retainGap('timeout');
        throw new Error('The current Answered window did not expose the exact question or a continuation', { cause });
      }
    }

    stage('answered-exact-row');
    if (state.visibleTitleLinks === 1)
      return { answered, row, result, boardWindow: page.url(), pagesVisited: visited.size };
    if (visited.size > maxContinuations) {
      stage('answered-continuation-limit');
      throw new Error('The Answered list exceeded the test continuation limit');
    }

    stage('answered-continuation-link');
    const href = await next.getAttribute('href');
    if (!href) throw new Error('The exposed Next link had no destination');
    const target = new URL(href, page.url());
    if (
      withoutCursor(target) !== filterWindow ||
      target.searchParams.getAll('cursor').length !== 1 ||
      !target.searchParams.get('cursor')
    )
      throw new Error('The Next link did not advance the same filtered Board window');
    const destination = canonicalQuestionUrl(target.href);
    if (visited.has(destination)) throw new Error('The Next link repeated an Answered Board window');
    visited.add(destination);
    expectedWindow = destination;

    stage('answered-continuation-commit');
    await activate(next);
    await page.waitForURL((url) => canonicalQuestionUrl(url.href) === destination);
    // The address can change ahead of the routed content. Do not scan the previous sparse page again.
    const previousNext = next.and(page.locator(`a[href=${JSON.stringify(href)}]`));
    await previousNext.waitFor({ state: 'hidden', timeout: boardWindowTimeout });
    await expectAnswered();
  }
}

const threadEntryTimeout = 25_000;
const inputPrefix = '[answered-thread-entry] ';
const inputEvents = [
  'touch-exact-link',
  'touch-other-control',
  'touch-other-surface',
  'click-exact-link',
  'click-other-control',
  'click-other-surface',
  'click-canceled',
] as const;

export type AnsweredThreadEntry = {
  input: (typeof inputEvents)[number][];
  activation: 'pending' | 'returned' | 'timed-out' | 'failed';
  address: 'unobserved' | 'board-window' | 'exact-thread' | 'other';
  documentRequests: number;
  documentStatuses: number[];
  tap?: ThreadTapFailure;
  landmark: 'not-checked' | 'exact-heading' | 'other-thread-heading' | 'route-state' | 'alert' | 'missing';
};

/** A completed tap and a Board card heading are insufficient to admit the destination Thread. */
export async function openAnsweredThread({
  result,
  target,
  threadId,
  title,
  activate,
  touch = false,
  stage,
  record,
}: {
  result: Locator;
  target: URL;
  threadId: string;
  title: string;
  activate: ThreadRowActivate;
  touch?: boolean;
  stage: (operation: string) => void;
  record: (entry: AnsweredThreadEntry) => void;
}) {
  const page = result.page();
  const expected = canonicalQuestionUrl(target.href);
  const previous = canonicalQuestionUrl(page.url());
  const exactAddress = (url: URL) => canonicalQuestionUrl(url.href) === expected;
  const main = page.getByRole('main');
  const header = main.locator('[data-slot="conversation-header"]');
  const entry: AnsweredThreadEntry = {
    input: [],
    activation: 'pending',
    address: 'unobserved',
    documentRequests: 0,
    documentStatuses: [],
    landmark: 'not-checked',
  };
  const onConsole = (message: ConsoleMessage) => {
    const text = message.text();
    if (!text.startsWith(inputPrefix)) return;
    const event = inputEvents.find((value) => text === inputPrefix + value);
    if (event && !entry.input.includes(event)) entry.input.push(event);
  };
  const isThreadDocument = (request: Request) => {
    if (!request.isNavigationRequest() || request.resourceType() !== 'document' || request.method() !== 'GET')
      return false;
    const url = new URL(request.url());
    return url.origin === target.origin && url.pathname === target.pathname;
  };
  const onRequest = (request: Request) => {
    if (isThreadDocument(request)) entry.documentRequests += 1;
  };
  const onResponse = (response: Response) => {
    if (isThreadDocument(response.request()) && entry.documentStatuses.length < 4)
      entry.documentStatuses.push(response.status());
  };
  page.on('console', onConsole);
  page.on('request', onRequest);
  page.on('response', onResponse);
  let inputObserver: Awaited<ReturnType<typeof observeThreadRowInput>> | undefined;
  let activationPhase: ThreadRowActivationPhase | 'observe' = 'observe';
  try {
    stage('answered-thread-activate');
    try {
      inputObserver = await observeThreadRowInput(result, threadId, inputPrefix, touch);
      await activate(result, (phase) => {
        activationPhase = phase;
      });
      entry.activation = 'returned';
    } catch (error) {
      entry.activation = error instanceof Error && error.name === 'TimeoutError' ? 'timed-out' : 'failed';
      if (touch)
        entry.tap = {
          phase: activationPhase,
          locatorMatches: null,
          playwright: describeThreadTapError(error),
          dom: null,
        };
      throw error;
    }

    stage('answered-thread-navigation');
    await page.waitForURL(exactAddress, { waitUntil: 'commit', timeout: threadEntryTimeout });

    stage('answered-thread-heading');
    await header
      .getByRole('heading', { name: title, level: 1, exact: true })
      .waitFor({ state: 'visible', timeout: threadEntryTimeout });
    entry.landmark = 'exact-heading';
  } catch (error) {
    if (exactAddress(new URL(page.url())) && entry.activation === 'returned') {
      entry.landmark = 'missing';
      for (const [kind, landmark] of [
        ['route-state', main.locator('[data-route-state]').first()],
        ['alert', main.getByRole('alert').first()],
        ['other-thread-heading', header.getByRole('heading', { level: 1 })],
      ] as const) {
        if (await landmark.isVisible().catch(() => false)) {
          entry.landmark = kind;
          break;
        }
      }
    }
    throw error;
  } finally {
    if (entry.tap) entry.tap.locatorMatches = await result.count().catch(() => null);
    if (inputObserver) {
      const dom = await inputObserver
        .evaluate((observer, capture) => observer.finish(capture), Boolean(entry.tap))
        .catch(() => null);
      if (entry.tap) entry.tap.dom = dom ?? null;
      await inputObserver.dispose().catch(() => {});
    }
    const address = canonicalQuestionUrl(page.url());
    entry.address = address === expected ? 'exact-thread' : address === previous ? 'board-window' : 'other';
    page.off('response', onResponse);
    page.off('request', onRequest);
    page.off('console', onConsole);
    record(entry);
  }
  return entry;
}
