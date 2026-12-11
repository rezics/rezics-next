import type { FeedPage } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { expect, setDefaultTimeout } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { STANDARD_QUESTION_ID } from '../../../../services/kernel/src/rating/standard-question.ts';
import {
  GLOBAL_CONTEXT,
  GLOBAL_CONTEXT_RESOURCE,
} from '../../../../services/kernel/src/semantic/contract/global-context.ts';
import { subjectHref } from '../../src/subject/subject-href.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('native Home filters');
const kind = 'schema:Book';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  await prepareNativeWebSearch('first-public-home-filters');
  stack = await startNativeWebStack({
    bundledClient: true,
    localShowcaseBoardCreation: true,
    mixedDiscovery: true,
  });
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

async function request<T>(
  persona: string,
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: unknown,
  revision?: string,
): Promise<T> {
  const headers = new Headers();
  if (method !== 'GET') headers.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  if (body !== undefined) headers.set('content-type', 'application/json');
  if (revision !== undefined) headers.set('if-match', JSON.stringify(revision));
  const response = await stack.kernel(
    path,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    persona,
  );
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} as ${persona} returned HTTP ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

function write<T>(persona: string, path: string, body?: unknown, method: 'POST' | 'PUT' = 'POST', revision?: string) {
  return request<T>(persona, path, method, body, revision);
}

async function waitForSearchPopulation(
  address: string,
  scope: { spaceId: string; kind: string },
  subjectIds: readonly string[],
) {
  const query = new URLSearchParams({ stream: 'home', limit: '20', ...scope });
  const until = Date.now() + 180_000;
  let observation = 'not attempted';
  while (Date.now() < until) {
    const response = await stack.kernel(`/v1/feedItems?${query}`, { headers: { 'accept-language': 'en' } });
    const data = (await response.json()) as FeedPage & { code?: string };
    if (response.ok) {
      const ids = data.feedItems.filter(({ source }) => source === 'discovery').map(({ key }) => key.id);
      if (data.sources.discovery === 'ready' && subjectIds.every((id) => ids.includes(id))) return;
      observation = `Discovery ${data.sources.discovery} with ${ids.length} hits`;
    } else observation = `HTTP ${response.status} (${data.code ?? 'unknown problem'})`;
    await Bun.sleep(1_000);
  }
  throw new Error(`W13 native Discovery did not serve both published Books from ${address}: ${observation}`);
}

async function observeSpaceSelection(page: Page, from: number, spaceId: string, subjectIds: readonly string[]) {
  const browserReads = async () =>
    (await stack.sampleKernelRequests())
      .slice(from)
      .flatMap(({ fixtureRequest, method, url, authorization, responseStatus }) => {
        const { pathname, searchParams } = new URL(url, stack.kernelOrigin);
        if (fixtureRequest || method !== 'GET' || pathname !== '/v1/feedItems') return [];
        return [
          {
            stream: searchParams.get('stream'),
            kind: searchParams.has('kind') ? (searchParams.get('kind') === kind ? kind : 'other') : null,
            space: searchParams.has('spaceId') ? (searchParams.get('spaceId') === spaceId ? spaceId : 'other') : null,
            limit: searchParams.get('limit'),
            question: searchParams.has('ratingQuestionId'),
            cursor: searchParams.has('cursor'),
            authenticated: Boolean(authorization),
            status: responseStatus ?? null,
          },
        ];
      })
      .slice(-8);
  const documentState = page.evaluate((ids) => {
    const home = document.querySelector('[data-home-feed-mounted="true"]');
    const result = home?.querySelector('[data-feed-result-state]');
    return {
      mounted: Boolean(home),
      state: result?.getAttribute('data-feed-result-state') ?? null,
      busy: result?.getAttribute('aria-busy') ?? null,
      sources: result?.getAttribute('data-feed-source-state') ?? null,
      empty: result?.querySelector('[data-feed-empty-state]')?.getAttribute('data-feed-empty-state') ?? null,
      spaceSelected: Boolean(home?.querySelector('[data-home-filter-remove="space"]')),
      typeSelected: Boolean(home?.querySelector('[data-home-filter-remove="kind"]')),
      books: ids.filter((id) => result?.querySelector(`[data-feed-source] a[href^="/en/subjects/${id}/"]`)),
    };
  }, subjectIds);
  const readAlice = async () => {
    const query = new URLSearchParams({ stream: 'home', kind, spaceId, limit: '20' });
    const response = await stack.kernel(
      `/v1/feedItems?${query}`,
      { headers: { 'accept-language': 'en' }, signal: AbortSignal.timeout(20_000) },
      'alice',
    );
    const data = (await response.json().catch(() => null)) as (Partial<FeedPage> & { code?: string }) | null;
    return {
      status: response.status,
      problem: data?.code && /^[a-z_]{1,48}$/u.test(data.code) ? data.code : null,
      sources: data?.sources ?? null,
      books:
        data?.feedItems
          ?.filter(({ key }) => subjectIds.includes(key.id))
          .map(({ key, source }) => ({ id: key.id, source })) ?? [],
    };
  };
  const [browser, dom, alice] = await Promise.all([
    settledWithin(browserReads(), 5_000).catch(() => null),
    settledWithin(documentState, 5_000).catch(() => null),
    settledWithin(readAlice(), 23_000).catch(() => null),
  ]);
  console.info('W13 exact Space selection evidence', JSON.stringify({ spaceId, subjectIds, browser, dom, alice }));
}

async function openPublicDiscoverySubject(subject: { id: string; label: string }) {
  const context = await auth.newContext('anonymous');
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(45_000);
    const offset = (await stack.sampleKernelRequests()).length;
    const response = await page.goto(new URL('/en/', stack.web).href, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    const feed = page.locator('[data-home-feed-mounted="true"]').getByRole('region', {
      name: 'Discover',
      exact: true,
    });
    const primary = feed
      .locator('[data-feed-source="discovery"]')
      .getByRole('link', { name: subject.label, exact: true });
    await primary.waitFor({ state: 'visible' });
    const { href } = subjectHref(subject, 'en');
    expect(await primary.getAttribute('href')).toBe(href);
    const native = (await stack.sampleKernelRequests()).slice(offset).find(({ fixtureRequest, method, url }) => {
      const address = new URL(url, stack.kernelOrigin);
      return (
        !fixtureRequest &&
        method === 'GET' &&
        address.pathname === '/v1/feedItems' &&
        address.searchParams.get('stream') === 'home' &&
        address.searchParams.get('limit') === '20' &&
        !address.searchParams.has('spaceId') &&
        !address.searchParams.has('kind') &&
        !address.searchParams.has('ratingQuestionId')
      );
    });
    expect(native).toMatchObject({ authorization: null, responseStatus: 200 });
    // The primary overlay's center can be covered by the row's independent action bar.
    await primary.click({ position: { x: 8, y: 8 } });
    await page.waitForURL(new URL(href, stack.web).href);
    await page
      .getByRole('main')
      .getByRole('heading', { name: subject.label, exact: true })
      .waitFor({ state: 'visible' });
    console.info(`W11 signed-out Home opened canonical Subject ${href} from its exact native Discovery card`);
  } finally {
    await context.close();
  }
}

async function selectOption(page: Page, picker: Locator, label: string) {
  await picker.press('ArrowDown');
  const option = page.getByRole('option', { name: label, exact: true });
  await option.waitFor({ state: 'visible' });
  const bound = await page.getByRole('option').count();
  for (let move = 0; move < bound; move++) {
    if ((await option.getAttribute('data-highlighted')) !== null) {
      await page.keyboard.press('Enter');
      return;
    }
    await page.keyboard.press('ArrowDown');
  }
  throw new Error(`Home selector did not highlight '${label}'`);
}

nativeTest(
  'W13 combines Type, exact Space and rating question on Home and retries the same native selection',
  420_000,
  async () => {
    for (const group of ['personal_library', 'reading_progress'])
      await write('governor', `/v1/platform/exposure/${group}:open`);
    const { accountId } = await stack.authPersona('bob');
    await write('governor', '/v1/grants', {
      resource: GLOBAL_CONTEXT_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: ['space:create', 'realm:create', 'board:create', 'subject:create'],
      valid: '(,)',
    });

    const spaceTitle = 'W13 Reader Space';
    const { space } = await write<{ space: { spaceId: string; headRevisionId: string } }>('bob', '/v1/spaces', {
      title: spaceTitle,
    });
    const { spaceId } = space;
    const address = `w13-reader-${crypto.randomUUID().slice(0, 8)}`;
    await write('bob', `/v1/spaces/${spaceId}/address`, { address }, 'PUT', space.headRevisionId);
    const { realm } = await write<{ realm: { realmId: string } }>('bob', '/v1/realms', {
      spaceId,
      title: 'W13 Reading Realm',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const makeSubject = (type: string, label: string) =>
      write<{ subject: { id: string } }>('bob', '/v1/subjects', { type, labels: { en: label } });
    const eligibleTitle = 'W13 Lantern Review Book';
    const controlTitle = 'W13 Unreviewed Book';
    const { subject: eligible } = await makeSubject(kind, eligibleTitle);
    const { subject: control } = await makeSubject(kind, controlTitle);
    for (const subjectId of [eligible.id, control.id]) {
      await write('bob', `/v1/realms/${realm.realmId}/publications`, { subjectId });
    }

    const { subject: boardConcept } = await makeSubject('skos:Concept', 'W13 Book reviews');
    const { board } = await write<{ board: { id: string } }>('bob', '/v1/audiences', {
      conceptId: boardConcept.id,
      title: 'W13 Book reviews',
      purpose: 'reviews',
      visibility: 'published',
    });
    const { units, revision } = await write<{ units: number; revision: number }>(
      'bob',
      `/v1/subjects/${eligible.id}/ratings/${STANDARD_QUESTION_ID}/vote`,
      { units: 14 },
      'PUT',
    );
    await write('bob', '/v1/threads', {
      kind: 'review',
      title: 'W13 cited Book review',
      body: fromPlainText('A review of the eligible Book with the exact counted question citation.'),
      licence: 'CC-BY-4.0',
      boardId: board.id,
      subjectIds: [eligible.id],
      visibility: 'published',
      voteCitation: { questionId: STANDARD_QUESTION_ID, units, revision },
    });
    const { label: kindLabel } = await request<{ label: string }>(
      'anonymous',
      '/v1/definitionTypes/schema%3ABook?locale=en',
      'GET',
    );
    const { label: questionLabel } = await request<{ label: string }>(
      'alice',
      `/v1/rating-questions/${STANDARD_QUESTION_ID}`,
      'GET',
    );
    await waitForSearchPopulation(address, { kind, spaceId }, [eligible.id, control.id]);
    let discoveryFailure: Error | undefined;
    if (process.env.NATIVE_WEB_HOME_FILTERS_ONLY !== '1') {
      try {
        await openPublicDiscoverySubject({ id: eligible.id, label: eligibleTitle });
      } catch (cause) {
        discoveryFailure = new Error('W11 could not open the exact public Subject from Home', { cause });
        console.error(discoveryFailure);
      }
    }
    const priorRequests = await settledWithin(stack.sampleKernelRequests(), 5_000).catch(() => undefined);
    const signedInOffset = priorRequests?.length ?? 0;
    const journey = await auth.signIn('alice', { returnTo: '/en/', context: await auth.newContext('alice') });
    const page = journey.continueOnPage();
    try {
      page.setDefaultTimeout(45_000);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const home = page.locator('[data-home-feed-mounted="true"]');
      const discover = home.getByRole('region', { name: 'Discover', exact: true });
      const positiveCard = discover.getByRole('link', { name: eligibleTitle, exact: true });
      const negativeCard = discover.getByRole('link', { name: controlTitle, exact: true });
      const openFilters = home.getByRole('button', { name: 'Filters', exact: true });
      await openFilters.click();
      const filters = home.getByRole('dialog', { name: 'Filters', exact: true });
      const type = filters.getByRole('region', { name: 'Type', exact: true });
      await type.getByRole('button', { name: 'Load types', exact: true }).click();
      await type.getByRole('button', { name: 'More types', exact: true }).waitFor({ state: 'visible' });
      await selectOption(page, type.getByRole('combobox', { name: 'Type', exact: true }), kindLabel);

      const spaceFilter = filters.getByRole('region', { name: 'Space address or URL', exact: true });
      await spaceFilter.getByRole('textbox', { name: 'Space address or URL', exact: true }).fill(address);
      await spaceFilter.getByRole('button', { name: 'Look up Space', exact: true }).click();
      await spaceFilter
        .getByText(`${spaceTitle} /realms/by-address/${address}`, { exact: true })
        .waitFor({ state: 'visible' });
      await spaceFilter.getByRole('button', { name: 'Use this Space', exact: true }).click();
      try {
        await positiveCard.waitFor({ state: 'visible' });
        await negativeCard.waitFor({ state: 'visible' });
      } catch (cause) {
        await observeSpaceSelection(page, signedInOffset, spaceId, [eligible.id, control.id]);
        throw cause;
      }
      expect(await negativeCard.getAttribute('href')).toBe(
        subjectHref({ id: control.id, label: controlTitle }, 'en').href,
      );

      const question = filters.getByRole('region', { name: 'Rating question', exact: true });
      await question.getByRole('button', { name: 'Load questions', exact: true }).click();
      await question.getByRole('button', { name: 'Next questions', exact: true }).waitFor({ state: 'visible' });
      const questionPicker = question.getByRole('combobox', { name: 'Rating question', exact: true });

      const expected = { stream: 'home', kind, spaceId, ratingQuestionId: STANDARD_QUESTION_ID, limit: '20' };
      const selectedRequests = async () =>
        (await stack.sampleKernelRequests()).filter(({ url, method, fixtureRequest }) => {
          if (fixtureRequest || method !== 'GET') return false;
          const address = new URL(url, stack.kernelOrigin);
          return (
            address.pathname === '/v1/feedItems' &&
            address.searchParams.get('ratingQuestionId') === STANDARD_QUESTION_ID
          );
        });

      await selectOption(page, questionPicker, questionLabel);
      await negativeCard.waitFor({ state: 'hidden' });
      await positiveCard.waitFor({ state: 'visible' });
      const [first, ...other] = await selectedRequests();
      expect(other).toHaveLength(0);
      if (!first) throw new Error('Mounted Home did not dispatch the exact question selection');
      expect(first.responseStatus).toBe(200);
      const selectedSearch = new URL(first.url, stack.kernelOrigin);
      expect([...selectedSearch.searchParams].sort()).toEqual(Object.entries(expected).sort());

      // A deadline on this exact request belongs to the feed's Retry. Question admission has its own recovery.
      await question.getByRole('button', { name: 'Clear question', exact: true }).click();
      await negativeCard.waitFor({ state: 'visible' });
      await stack.injectKernelFailureOnce({
        method: 'GET',
        path: selectedSearch.pathname,
        search: selectedSearch.search,
        status: 503,
        body: JSON.stringify({ code: 'deadline_exceeded' }),
      });
      await selectOption(page, questionPicker, questionLabel);
      await home.locator('[data-feed-empty-state="deadline"]').waitFor({ state: 'visible' });
      await filters.getByRole('button', { name: 'Close filters', exact: true }).click();
      await discover.getByRole('button', { name: 'Try again', exact: true }).click();
      await positiveCard.waitFor({ state: 'visible' });

      expect(await positiveCard.getAttribute('href')).toBe(
        subjectHref({ id: eligible.id, label: eligibleTitle }, 'en').href,
      );
      expect(await negativeCard.count()).toBe(0);
      const requests = await selectedRequests();
      expect(requests.map(({ responseStatus }) => responseStatus)).toEqual([200, 503, 200]);
      expect(
        requests.every(({ url, authorization }) => url === first.url && authorization?.startsWith('Bearer ')),
      ).toBe(true);
      console.info(
        `W13 mounted selected Home retained Space ${spaceId}, question ${STANDARD_QUESTION_ID}, and Book ${eligible.id} through native 200/503/200`,
      );
    } finally {
      await journey.context.close();
    }
    if (discoveryFailure) throw discoveryFailure;
  },
  lifecycle,
);
