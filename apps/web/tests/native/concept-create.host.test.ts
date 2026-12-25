import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { candidateContext } from '../../src/subject/candidates.ts';
import { subjectHref } from '../../src/subject/subject-href.ts';
import {
  creationJson,
  creationPosts,
  creationReadStatuses,
  inspectCreatedSubjectId,
  expectExactCreationRetry,
  failNextCreationCheck,
  loseCreationResponse,
  reviewAndCreate,
  withCreationRevoked,
} from './catalogue-creation-fixture.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('concept-create');

function candidateWrites() {
  return suite.stack.kernelRequests().filter((request) => {
    if (request.fixtureRequest || !request.body) return false;
    return request.method === 'POST' && request.url.includes('/candidates');
  });
}

async function selectConceptType(page: Page) {
  await chooseBrowserSelect(page.getByLabel(m.catalogue_create_type(), { exact: true }), 'Concept');
}

async function confirmIdentity(page: Page, label: string) {
  await page.locator('#create-language-0').fill('en');
  await page.locator('#create-label-0').fill(label);
  await page.getByRole('button', { name: m.identity_intake_search(), exact: true }).click();
  await page.getByRole('button', { name: m.identity_intake_continue(), exact: true }).click();
}

suite.test('eligible Concept create retries unknown delivery with the same key and recovers a known id', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/concept' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/concept`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('#create-type').waitFor({ state: 'visible' });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  await selectConceptType(page);
  const label = `Native concept ${crypto.randomUUID().slice(0, 8)}`;
  await confirmIdentity(page, label);
  await loseCreationResponse(page, label, () => reviewAndCreate(page, m.concept_create_review_title()));
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  const created = await creationPosts(stack, label);
  expectExactCreationRetry(created);
  expect(JSON.parse(created[0]!.body!).type).toBe('skos:Concept');

  await page.goto(`${stack.web}/en/catalogue/concept`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  await selectConceptType(page);
  const recoveredLabel = `Recovered concept ${crypto.randomUUID().slice(0, 8)}`;
  await confirmIdentity(page, recoveredLabel);
  await stack.injectCreatedSubjectReadFailureOnce({ status: 503, body: '{"title":"Reader temporarily unavailable"}' });
  await reviewAndCreate(page, m.concept_create_review_title());
  const outcome = page.getByRole('region', { name: m.catalogue_create_created(), exact: true });
  await outcome.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  const recoveredId = await inspectCreatedSubjectId(outcome);
  expect(recoveredId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
  expect(await creationReadStatuses(stack, recoveredId)).toEqual([503]);
  await outcome.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await page.waitForURL((url) => url.pathname.includes(`/subjects/${recoveredId}`));
  expect(await creationPosts(stack, recoveredLabel)).toHaveLength(1);
});

suite.test('guest, unavailable observation, and revoked grant stay distinct from Concept creation', async ({ stack, auth }) => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/concept`, { waitUntil: 'domcontentloaded' });
  await guest.getByText(m.identity_intake_authority_guest()).waitFor({ state: 'visible' });
  expect(await guest.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await guest.locator('#create-subject-submit').isDisabled()).toBe(true);
  await guest.close();

  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/concept' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await failNextCreationCheck(stack);
  await page.goto(`${stack.web}/en/catalogue/concept`, { waitUntil: 'domcontentloaded' });
  await page.getByText(m.identity_intake_authority_dependency()).waitFor({ state: 'visible' });
  expect(await page.getByLabel('Type', { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry() }).click();
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });

  const alice = await stack.authPersona('alice');
  await withCreationRevoked(stack, alice.accountId, async () => {
    await page.goto(`${stack.web}/en/catalogue/concept`, { waitUntil: 'domcontentloaded' });
    await page.getByText(m.identity_intake_authority_refused_permission()).waitFor({ state: 'visible' });
    await selectConceptType(page);
    const refusedLabel = `Refused concept ${crypto.randomUUID().slice(0, 8)}`;
    await page.locator('#create-label-0').fill(refusedLabel);
    expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
    expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
  });
});

suite.test('an expired classification handoff still creates and never writes a classification', async ({ stack, auth }) => {
  const token = crypto.randomUUID();
  const journey = await auth.signIn('alice', {
    returnTo: `/en/catalogue/concept?classificationHandoff=${token}`,
  });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.getByText(m.classification_create_handoff_invalid()).waitFor({
    state: 'visible',
  });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  await selectConceptType(page);
  const label = `Handoff concept ${crypto.randomUUID().slice(0, 8)}`;
  await confirmIdentity(page, label);
  await reviewAndCreate(page, m.concept_create_review_title());
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  const createdId = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  expect(await creationPosts(stack, label)).toHaveLength(1);
  expect(candidateWrites()).toHaveLength(0);
});

suite.test('an acknowledged detour resumes by UUID and returns a fresh suggestion without a classification write', async ({ stack, auth }) => {
  const sourceLabel = `Native classification source ${crypto.randomUUID().slice(0, 8)}`;
  const source = await creationJson<{ subject: { id: string } }>(
    await stack.kernel(
      '/v1/subjects',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({ type: 'wd:Q95074', labels: { en: sourceLabel } }),
      },
      'alice',
    ),
    'create classification source',
  );
  const reader = await stack.authPersona('alice');
  const token = crypto.randomUUID();
  const holder = crypto.randomUUID();
  const returnPath = `${subjectHref({ id: source.subject.id, label: sourceLabel }, 'en').href}/character`;
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/concept' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.goto(`${stack.web}/en/catalogue/concept`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    ({ token, holder, sourceId, sourceLabel, reader, returnPath }) => {
      window.sessionStorage.setItem(
        `rezics:classification-create-handoff:${token}`,
        JSON.stringify({
          version: 1,
          token,
          createdAt: Date.now(),
          sourceId,
          sourceLabel,
          sourceType: 'wd:Q95074',
          returnPath,
          reader,
          context: candidateContext,
          releaseDigest: 'native-release',
          propertyId: 'schema:keywords',
          propertyLabel: 'keywords',
          holder,
          originalStatementId: null,
          targets: ['skos:Concept'],
          drafts: [
            {
              holder,
              property: 'schema:keywords',
              source: null,
              included: true,
              statement: {
                property: { id: 'schema:keywords' },
                value: { type: 'value', content: '' },
                qualifiers: [],
                references: [],
                rank: 'normal',
              },
              baseline: null,
            },
          ],
          reviewFingerprint: '',
          phase: 'creating',
        }),
      );
    },
    { token, holder, sourceId: source.subject.id, sourceLabel, reader: reader.accountId, returnPath },
  );
  await page.goto(`${stack.web}/en/catalogue/concept?classificationHandoff=${token}`, {
    waitUntil: 'domcontentloaded',
  });
  await page.getByText(m.identity_intake_authority_allowed()).waitFor({ state: 'visible' });
  await selectConceptType(page);
  const label = `Native resumed concept ${crypto.randomUUID().slice(0, 8)}`;
  await confirmIdentity(page, label);
  await stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable"}',
  });
  await page.getByRole('button', { name: m.rw_catalogue_review(), exact: true }).click();
  await page.getByRole('region', { name: m.concept_create_review_title(), exact: true }).waitFor();
  await page.getByRole('button', { name: m.catalogue_create_submit(), exact: true }).click();
  const result = page.getByRole('region', { name: m.catalogue_create_created(), exact: true });
  await result.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  const createdId = await inspectCreatedSubjectId(result);
  expect(createdId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(await creationPosts(stack, label)).toHaveLength(1);

  expect(await creationReadStatuses(stack, createdId)).toEqual([503]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(createdId, { exact: true }).waitFor({ state: 'visible' });
  expect(await creationPosts(stack, label)).toHaveLength(1);
  await page.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await page.getByText(m.concept_create_reader_disclosure(), { exact: true }).click();
  await page.getByText(label, { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('skos:Concept', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('schema:Thing', { exact: true }).waitFor({ state: 'visible' });
  expect(await creationReadStatuses(stack, createdId)).toEqual([503, 200]);
  await page.getByRole('button', { name: m.classification_create_return_to_draft(), exact: true }).click();
  await page.waitForURL((url) => url.pathname === returnPath);
  await page.getByRole('button', { name: m.classification_create_choose(), exact: true }).waitFor();
  const attempts = await creationPosts(stack, label);
  expect(attempts).toHaveLength(1);
  const [createdPost] = attempts;
  expect(createdPost && (JSON.parse(createdPost.body!) as { type?: string }).type).toBe('skos:Concept');
  expect(
    stack.kernelRequests().some((request) => request.method === 'POST' && request.url === '/v1/viewerActions'),
  ).toBe(true);
  expect(candidateWrites()).toHaveLength(0);
});
