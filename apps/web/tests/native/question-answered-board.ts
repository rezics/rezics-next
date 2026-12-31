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
const questionWindowTimeout = 15_000;

export function canonicalQuestionUrl(href: string) {
  const url = new URL(href);
  url.searchParams.sort();
  return url.href;
}

function withoutCursor(url: URL) {
  const window = new URL(url);
  window.searchParams.delete('communityCursor');
  window.hash = '';
  return canonicalQuestionUrl(window.href);
}

export type AnsweredWindowGap = {
  phase: 'initial' | 'timeout';
  window: number;
  cursorPresent: boolean;
  urlCurrent: boolean;
  hydrated: boolean;
  memberReady: boolean | null;
  rows: number;
  exactRows: number;
  visibleTitleLinks: number;
  visibleNextLinks: number;
  empty: boolean;
  restart: boolean;
};

/** Follow the mounted Subject Questions window, including sparse continuations. */
export async function findQuestionThread(
  page: Page,
  thread: { id: string; title: string },
  activate: (locator: Locator) => Promise<void>,
  stage: (operation: string) => void,
  options: { member?: boolean; recordGap?: (gap: AnsweredWindowGap) => void } = {},
) {
  const questions = page.getByRole('region', { name: 'Questions', exact: true });
  const result = questions
    .getByRole('link', { name: thread.title, exact: true })
    .and(questions.locator(`a[href*="/threads/${thread.id}/"]`));
  const row = result.locator('xpath=ancestor::li[1]');
  const next = questions.getByRole('navigation', { name: 'Questions', exact: true }).locator('a[rel="next"]');
  const hydrated = page.locator('html[data-hydrated]');
  const memberStart = options.member
    ? page.getByRole('link', { name: /^Ask a question in /u }).and(page.locator('a[href*="/publish/"]'))
    : undefined;
  const visibleResult = result.filter({ visible: true });
  const visibleNext = next.filter({ visible: true });
  const firstWindow = canonicalQuestionUrl(page.url());
  const subjectWindow = withoutCursor(new URL(firstWindow));

  const visited = new Set([firstWindow]);
  let expectedWindow = firstWindow;
  for (;;) {
    stage('answered-window-ready');
    const readWindow = async () => ({
      urlCurrent: canonicalQuestionUrl(page.url()) === expectedWindow,
      hydrated: (await hydrated.count()) === 1,
      memberReady: memberStart ? (await memberStart.count()) === 1 : null,
      exactRows: await row.count(),
      visibleTitleLinks: await visibleResult.count(),
      visibleNextLinks: await visibleNext.count(),
    });
    type Window = Awaited<ReturnType<typeof readWindow>>;
    const canAct = (state: Window) =>
      state.urlCurrent &&
      state.hydrated &&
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
        cursorPresent: new URL(expectedWindow).searchParams.has('communityCursor'),
        rows: await questions.locator('[data-feed-kind="question"]').count(),
        empty: (await questions.getByText('No questions yet', { exact: false }).filter({ visible: true }).count()) > 0,
        restart:
          (await questions
            .getByRole('link', { name: /Restart/u })
            .filter({ visible: true })
            .count()) > 0,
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
            { timeout: questionWindowTimeout },
          )
          .toBe(true);
      } catch (cause) {
        await retainGap('timeout');
        throw new Error('The current Answered window did not expose the exact question or a continuation', { cause });
      }
    }

    stage('answered-exact-row');
    if (state.visibleTitleLinks === 1) return { row, result, questionsWindow: page.url(), pagesVisited: visited.size };
    if (visited.size > maxContinuations) {
      stage('answered-continuation-limit');
      throw new Error('The Answered list exceeded the test continuation limit');
    }

    stage('answered-continuation-link');
    const href = await next.getAttribute('href');
    if (!href) throw new Error('The exposed Next link had no destination');
    const target = new URL(href, page.url());
    if (
      withoutCursor(target) !== subjectWindow ||
      target.searchParams.getAll('communityCursor').length !== 1 ||
      !target.searchParams.get('communityCursor')
    )
      throw new Error('The Next link did not advance the same Subject Questions window');
    const destination = canonicalQuestionUrl(target.href);
    if (visited.has(destination)) throw new Error('The Next link repeated a Subject Questions window');
    visited.add(destination);
    expectedWindow = destination;

    stage('answered-continuation-commit');
    await activate(next);
    await page.waitForURL((url) => canonicalQuestionUrl(url.href) === destination);
    // The address can change ahead of the routed content. Do not scan the previous sparse page again.
    const previousNext = next.and(page.locator(`a[href=${JSON.stringify(href)}]`));
    await previousNext.waitFor({ state: 'hidden', timeout: questionWindowTimeout });
  }
}

// Inspect the return without focusing or scrolling the result on behalf of the reader.
export async function expectQuestionReturnFocus(result: Locator, phase?: (reason: string) => void) {
  phase?.('focus');
  await expect(result).toBeFocused();
  await expect
    .poll(
      async () => {
        const observation = await result.evaluate((link) => {
          const title = link.closest('li')?.querySelector('[data-content-item-slot="title"]');
          if (!title) return 'missing-title';
          if (document.activeElement !== link) return 'focus-lost';
          const rect = title.getBoundingClientRect();
          const header = document.querySelector('[data-shell-header]')?.getBoundingClientRect();
          const navigation = document.querySelector('[data-phone-navigation]')?.getBoundingClientRect();
          const top = Math.max(0, header?.bottom ?? 0);
          const bottom = navigation?.height ? Math.min(innerHeight, navigation.top) : innerHeight;
          const focus = link.getBoundingClientRect();
          const style = getComputedStyle(link);
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          if (!(rect.width > 0 && rect.height > 0)) return 'title-hidden';
          if (!(rect.top >= top)) return 'title-above-header';
          if (!(rect.bottom <= bottom)) return 'title-below-window';
          if (!(rect.left >= 0 && rect.right <= innerWidth)) return 'title-outside-width';
          if (!(focus.top >= top)) return 'focus-under-header';
          if (style.outlineStyle === 'none' || !(parseFloat(style.outlineWidth) > 0)) return 'outline-absent';
          if (!hit || (!link.contains(hit) && !title.contains(hit))) return 'title-obstructed';
          return 'ready';
        });
        if (observation !== 'ready') phase?.(observation);
        return observation;
      },
      { message: 'The focused question needs a visible outline and an unobstructed title' },
    )
    .toBe('ready');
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

/** A completed tap and a question card heading are insufficient to admit the destination Thread. */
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
