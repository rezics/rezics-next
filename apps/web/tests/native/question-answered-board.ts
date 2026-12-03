import type { Locator, Page } from 'playwright';
import { expect } from 'playwright/test';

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

/** Follow the mounted Next controls used by the routed Answered story, including sparse pages. */
export async function findAnsweredThread(
  page: Page,
  thread: { id: string; title: string },
  activate: (locator: Locator) => Promise<void>,
  stage: (operation: string) => void,
) {
  const questions = page.getByRole('region', { name: 'Questions', exact: true });
  const answered = questions.getByRole('link', { name: 'Answered', exact: true });
  const row = questions.locator(`[data-thread-id="${thread.id}"]`);
  const result = row.getByRole('link', { name: thread.title, exact: true });
  const next = questions.getByRole('link', { name: 'Next page', exact: true });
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
  for (;;) {
    stage('answered-exact-row');
    if (await result.isVisible()) return { answered, row, result, boardWindow: page.url(), pagesVisited: visited.size };
    if (!(await next.isVisible())) throw new Error('The exact question was absent at the end of the Answered list');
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

    stage('answered-continuation-commit');
    await activate(next);
    await page.waitForURL((url) => canonicalQuestionUrl(url.href) === destination);
    // The address can change ahead of the routed content. Do not scan the previous sparse page again.
    const previousNext = next.and(page.locator(`a[href=${JSON.stringify(href)}]`));
    await previousNext.waitFor({ state: 'hidden', timeout: boardWindowTimeout });
    await expectAnswered();
  }
}
