import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Page } from 'playwright';
import {
  createCatalogueContextCurationFixture,
  type CatalogueContextCurationFixture,
  type CatalogueContextSubject,
} from './catalogue-context-curation-fixture.ts';
import type { NativeKernelRequest } from './stack.ts';

setDefaultTimeout(600_000);

let fixture: CatalogueContextCurationFixture | undefined;

beforeAll(async () => {
  fixture = await createCatalogueContextCurationFixture();
}, 600_000);

afterAll(async () => {
  await fixture?.close();
}, 180_000);

type SubjectRead = {
  subject: {
    context: string;
    statements: Record<string, { id: string; value: { content?: unknown } }[]>;
    resolution: Record<string, string>;
  };
};

async function hydrate(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  const main = page.locator('#main-content');
  if (await main.count()) await main.waitFor({ state: 'visible' });
}

async function kernelJson<T>(path: string, persona?: string): Promise<T> {
  const response = await fixture!.stack.kernel(path, undefined, persona);
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${path} returned ${response.status}: ${text}`);
  return JSON.parse(text) as T;
}

async function liveRequests(after: number): Promise<NativeKernelRequest[]> {
  await fixture!.stack.refreshKernelRequests();
  return fixture!.stack
    .kernelRequests()
    .slice(after)
    .filter((request) => !request.fixtureRequest);
}

async function openReview(page: Page, subject: CatalogueContextSubject, search: string): Promise<void> {
  const url = `${fixture!.stack.web}${subject.href}/context-review?${search}`;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  expect(response?.status(), await page.locator('body').innerText()).toBe(200);
  await page.getByRole('heading', { name: 'Review Context', exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Review proposals', exact: true }).click();
  await page.locator('[data-context-comparison]').waitFor({ state: 'visible', timeout: 60_000 });
}

function deniedReload(page: Page) {
  return page
    .getByRole('status')
    .filter({ hasText: m.candidate_action_denied() })
    .getByRole('button', { name: m.candidate_reload() });
}

async function reloadContext(page: Page) {
  const review = page.getByRole('region', { name: m.candidate_title(), exact: true });
  await review.getByRole('button', { name: m.candidate_reload(), exact: true }).click();
  await review.getByText(m.candidate_loading(), { exact: true }).waitFor({ state: 'hidden' });
  await review.locator('[data-context-comparison]').waitFor({ state: 'visible', timeout: 60_000 });
}

async function confirmNamed(page: Page, name: string): Promise<void> {
  const region = await openConfirmation(page, name);
  await region.getByRole('button', { name, exact: true }).click();
}

async function openConfirmation(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).first().click();
  const region = page.getByRole('region', {
    name: m.candidate_confirm_title({ action: name }),
    exact: true,
  });
  await region.waitFor({ state: 'visible' });
  return region;
}

async function applyMode(page: Page, mode: 'replace' | 'inherit' | 'suppress', candidate?: string): Promise<void> {
  const modes = { replace: m.context_replace(), inherit: m.context_inherit(), suppress: m.context_suppress() };
  await chooseBrowserSelect(page.getByLabel(m.context_mode()), modes[mode]);
  if (candidate) {
    const draft = page.locator('[data-candidate-draft]');
    const included = draft.getByRole('checkbox', { checked: true });
    if (await included.count()) await included.click();
    await draft.locator(`#include-${candidate}`).click();
  }
  await confirmNamed(page, 'Apply to this Context');
  await page.getByText(m.context_saved(), { exact: true }).waitFor();
  await reloadContext(page);
}

function values(read: SubjectRead, property: string): unknown[] {
  return (read.subject.statements[property] ?? []).map((statement) => statement.value.content);
}

test('community Context review compares Global independently and replace inherit suppress keep Global unchanged', async () => {
  const { stack, auth, journey } = fixture!;
  const alice = await auth.signIn('alice');
  const page = await alice.context.newPage();
  const before = stack.kernelRequests().length;
  await openReview(page, journey, `context=${journey.contextId}&property=schema:inLanguage`);
  await page.getByText(m.context_inherited(), { exact: true }).waitFor();
  await page
    .getByRole('region', { name: m.context_global_values(), exact: true })
    .getByText('Japanese', { exact: true })
    .waitFor();
  await page.getByText('Community Context', { exact: true }).waitFor();
  const actionRead = (await liveRequests(before)).find(
    (request) => request.method === 'POST' && request.url.endsWith('/v1/viewerActions'),
  );
  expect(JSON.parse(actionRead!.body!).resources).toEqual([
    { type: 'semantic.context', id: journey.contextId },
    { type: 'semantic.subject', id: journey.id },
  ]);

  await page.getByRole('button', { name: 'Review suggestion', exact: true }).click();
  await confirmNamed(page, 'Accept suggestion');
  await page.getByText(m.context_accepted(), { exact: true }).waitFor();
  const accepted = (await liveRequests(before)).filter(
    (request) => request.method === 'POST' && request.url.includes(':accept'),
  );
  expect(accepted).toHaveLength(1);
  expect(accepted[0]!.url).toContain(journey.languageCandidate);

  await reloadContext(page);
  await applyMode(page, 'replace', journey.languageCandidate);
  await page.getByText(m.context_replaced(), { exact: true }).waitFor();
  const replacement = await kernelJson<SubjectRead>(`/v1/subjects/${journey.id}?context=${journey.contextId}`, 'alice');
  expect(values(replacement, 'schema:inLanguage')).toEqual(['en']);

  await applyMode(page, 'inherit');
  await page.getByText(m.context_inherited(), { exact: true }).waitFor();
  await applyMode(page, 'suppress');
  await page.getByText(m.context_suppressed(), { exact: true }).waitFor();

  const global = await kernelJson<SubjectRead>(`/v1/subjects/${journey.id}`);
  expect(global.subject.context).toBe('00000000-0000-8000-8000-000000000000');
  expect(values(global, 'schema:inLanguage')).toEqual(['ja']);
  expect(values(global, 'schema:author')).toEqual([journey.authorId]);

  const community = await kernelJson<SubjectRead>(`/v1/subjects/${journey.id}?context=${journey.contextId}`, 'alice');
  expect(community.subject.context).toBe(journey.contextId);
  expect(community.subject.resolution['schema:inLanguage']).toBe('suppressed');
  expect(values(community, 'schema:inLanguage')).toEqual([]);

  const slotStart = stack.kernelRequests().length;
  await openReview(page, journey, `context=${journey.contextId}&property=schema:author&target=${journey.authorId}`);
  await page.getByText(m.context_relation_resolution(), { exact: true }).waitFor();
  const candidateReads = (await liveRequests(slotStart)).filter(
    (request) => request.method === 'GET' && request.url.includes('/candidates'),
  );
  expect(candidateReads.some((request) => request.url.includes(`target=${journey.authorId}`))).toBe(true);
  expect(candidateReads.every((request) => request.url.includes(`context=${journey.contextId}`))).toBe(true);
  await applyMode(page, 'inherit');
  const slotAdopts = (await liveRequests(slotStart)).filter(
    (request) => request.method === 'POST' && request.url.endsWith(':adopt'),
  );
  expect(slotAdopts.length).toBeGreaterThan(0);

  const stillGlobal = await kernelJson<SubjectRead>(`/v1/subjects/${journey.id}`);
  expect(values(stillGlobal, 'schema:inLanguage')).toEqual(['ja']);
  expect(values(stillGlobal, 'schema:author')).toEqual([journey.authorId]);
  expect(
    (await liveRequests(before)).some((request) => request.method !== 'GET' && request.url.startsWith('/v1/realms')),
  ).toBe(false);
  await page.close();
});

test('stale comparison keeps draft and mode; uncertain confirmation preserves the sealed key; reading grants no write', async () => {
  const { stack, auth, seams } = fixture!;
  const adoptPath = `/v1/subjects/${seams.id}:adopt`;
  const alice = await auth.signIn('alice');
  const page = await alice.context.newPage();
  await openReview(page, seams, `context=${seams.contextId}&property=schema:inLanguage`);
  await chooseBrowserSelect(page.getByLabel(m.context_mode()), m.context_suppress());
  const competition = await kernelJson<{ adoption: { head: number } | null }>(
    `/v1/subjects/${seams.id}/candidates?context=${seams.contextId}&property=schema:inLanguage&limit=20`,
    'alice',
  );
  const staleStart = stack.kernelRequests().length;
  const concurrent = await stack.kernel(
    adoptPath,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        context: seams.contextId,
        property: 'schema:inLanguage',
        mode: 'inherit',
        selection: [],
        expected_head: competition.adoption?.head ?? null,
      }),
    },
    'alice',
  );
  expect(concurrent.status).toBe(200);
  await confirmNamed(page, 'Apply to this Context');
  await page.getByText(m.candidate_draft_stale(), { exact: true }).waitFor();
  const stale = await liveRequests(staleStart);
  expect(stale.some((request) => request.method === 'GET' && request.url.includes('/candidates'))).toBe(true);
  expect(stale.filter((request) => request.method === 'POST' && request.url === adoptPath)).toHaveLength(0);
  expect(await page.getByLabel(m.context_mode()).innerText()).toBe(m.context_suppress());
  await reloadContext(page);
  expect(await page.getByLabel(m.context_mode()).innerText()).toBe(m.context_suppress());

  const uncertainStart = stack.kernelRequests().length;
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: adoptPath,
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/overloaded',
      title: 'Overloaded',
      status: 503,
      code: 'overloaded',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'not_applied',
    }),
  });
  await confirmNamed(page, 'Apply to this Context');
  await page.getByRole('button', { name: 'Retry confirmation', exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Retry confirmation', exact: true }).click();
  await page.getByText(m.context_saved(), { exact: true }).waitFor();
  const retries = (await liveRequests(uncertainStart)).filter(
    (request) => request.method === 'POST' && request.url === adoptPath,
  );
  expect(retries).toHaveLength(2);
  expect(JSON.parse(retries[0]!.body!)).toMatchObject({
    mode: 'suppress',
    context: seams.contextId,
    property: 'schema:inLanguage',
    selection: [],
  });
  expect(retries[0]!.idempotencyKey).toBe(retries[1]!.idempotencyKey);
  expect(retries[0]!.idempotencyKey).toBeTruthy();
  expect(retries[0]!.body).toBe(retries[1]!.body);

  await fixture!.grantContext(fixture!.bobAccountId, seams.contextId, ['context:accept', 'context:adopt']);
  const bob = await auth.signIn('bob');
  const bobPage = await bob.context.newPage();
  const actionStart = stack.kernelRequests().length;
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/overloaded',
      title: 'Overloaded',
      status: 503,
      code: 'overloaded',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'not_applied',
    }),
  });
  await openReview(bobPage, seams, `context=${seams.contextId}&property=schema:inLanguage`);
  await bobPage.getByText(m.candidate_actions_unavailable(), { exact: true }).waitFor();
  await reloadContext(bobPage);
  const actionRequests = (await liveRequests(actionStart)).filter(
    (request) => request.method === 'POST' && request.url.endsWith('/v1/viewerActions'),
  );
  expect(actionRequests.some((request) => request.failure?.status === 503)).toBe(true);
  expect(JSON.parse(actionRequests.at(-1)!.body!).resources).toEqual([
    { type: 'semantic.context', id: seams.contextId },
    { type: 'semantic.subject', id: seams.id },
  ]);

  await bobPage.getByRole('button', { name: 'Review suggestion', exact: true }).click();
  const acceptConfirmation = await openConfirmation(bobPage, 'Accept suggestion');
  await fixture!.revokeContext(fixture!.bobAccountId, seams.contextId, ['context:accept']);
  await acceptConfirmation.getByRole('button', { name: 'Accept suggestion', exact: true }).click();
  await deniedReload(bobPage).waitFor();
  const deniedAcceptance = (await liveRequests(actionStart)).filter(
    (request) => request.method === 'POST' && request.url.endsWith(':accept'),
  );
  expect(deniedAcceptance).toHaveLength(0);
  await reloadContext(bobPage);
  await bobPage.getByRole('button', { name: 'Review suggestion', exact: true }).click();
  expect(await bobPage.getByRole('button', { name: 'Accept suggestion', exact: true }).count()).toBe(0);
  expect(await bobPage.getByRole('button', { name: 'Apply to this Context', exact: true }).isDisabled()).toBe(false);

  await chooseBrowserSelect(bobPage.getByLabel(m.context_mode()), m.context_suppress());
  const adoptionConfirmation = await openConfirmation(bobPage, 'Apply to this Context');
  await fixture!.revokeContext(fixture!.bobAccountId, seams.contextId, ['context:adopt']);
  await adoptionConfirmation.getByRole('button', { name: 'Apply to this Context', exact: true }).click();
  await deniedReload(bobPage).waitFor();
  const deniedAdoption = (await liveRequests(actionStart)).filter(
    (request) => request.method === 'POST' && request.url === adoptPath,
  );
  expect(deniedAdoption).toHaveLength(0);
  await reloadContext(bobPage);
  expect(await bobPage.getByRole('button', { name: 'Apply to this Context', exact: true }).count()).toBe(0);
  const global = await kernelJson<SubjectRead>(`/v1/subjects/${seams.id}`);
  expect(values(global, 'schema:inLanguage')).toEqual(['ja']);
  await page.close();
  await bobPage.close();
});
