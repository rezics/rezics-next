import { afterAll, setDefaultTimeout, test } from 'bun:test';
import type { Page } from 'playwright';
import { expect } from 'playwright/test';
import en from '../../messages/en.json';
import {
  startCatalogueConsentFixture,
  type CatalogueConsentAddress,
  type CatalogueConsentFixture,
} from './catalogue-consent-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll } from './lifecycle.ts';
import type { NativeKernelRequest } from './stack.ts';

setDefaultTimeout(660_000);

const lifecycle = new NativeTestLifecycle('catalogue consent suite');
let fixture: CatalogueConsentFixture | undefined;

nativeBeforeAll(lifecycle, 900_000, async () => {
  fixture = await startCatalogueConsentFixture();
});
afterAll(async () => {
  await fixture?.close();
}, 180_000);
nativeAfterAll(lifecycle, 180_000);

async function hydrate(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}

async function openConsent(page: Page, address: CatalogueConsentAddress): Promise<void> {
  await page.goto(new URL(address.href, fixture!.stack.web).href, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await expect(page.getByRole('heading', { name: en.statement_consent_title, exact: true })).toBeVisible();
}

async function serverAction(page: Page, click: () => Promise<unknown>): Promise<void> {
  const response = await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname.includes('_serverFn'),
    ),
    click(),
  ]).then(([result]) => result);
  expect(response.status()).toBeLessThan(400);
}

async function kernelNow(): Promise<NativeKernelRequest[]> {
  await fixture!.stack.syncKernelRequests();
  return fixture!.stack.kernelRequests().filter((request) => !request.fixtureRequest);
}

function posts(requests: readonly NativeKernelRequest[], path: string): NativeKernelRequest[] {
  return requests.filter(
    (request) => request.method === 'POST' && new URL(request.url, 'http://kernel.test').pathname === path,
  );
}

function adviceRequests(
  requests: readonly NativeKernelRequest[],
  address: CatalogueConsentAddress,
): NativeKernelRequest[] {
  return requests.filter((request) => {
    const url = new URL(request.url, 'http://kernel.test');
    return (
      request.method === 'GET' &&
      url.pathname === `/v1/statements/${address.candidate}/consent` &&
      url.searchParams.get('subject') === address.id &&
      url.searchParams.get('property') === address.property &&
      url.searchParams.get('target') === address.slot.target
    );
  });
}

async function publicStatement(id: string, property: string, candidate: string): Promise<unknown> {
  const response = await fixture!.stack.kernel(`/v1/subjects/${id}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { subject: { statements?: Record<string, { id: string }[]> } };
  return body.subject.statements?.[property]?.find((statement) => statement.id === candidate) ?? null;
}

async function confirm(page: Page, operation: 'disclose' | 'retract'): Promise<void> {
  await page
    .getByRole('button', {
      name: operation === 'disclose' ? en.statement_consent_share : en.statement_consent_retract,
      exact: true,
    })
    .click();
  await page.getByRole('checkbox', { name: en.statement_consent_own, exact: true }).click();
  await serverAction(page, () =>
    page
      .getByRole('button', {
        name: operation === 'disclose' ? en.statement_consent_confirm : en.statement_consent_confirm_retract,
        exact: true,
      })
      .click(),
  );
}

test('website consent discloses and terminally retracts an unsourced assertion through the native BFF', async () => {
  const current = fixture!;
  const alice = await current.auth.signIn('alice');
  const page = alice.context.pages()[0] ?? (await alice.context.newPage());
  page.setDefaultTimeout(30_000);

  expect(await publicStatement(current.own.id, current.own.property, current.own.candidate)).toBeNull();
  const accepted = await current.stack.kernel(
    `/v1/subjects/${current.own.id}/candidates?property=${encodeURIComponent(current.own.property)}&target=${current.own.slot.target}`,
    {},
    'alice',
  );
  expect(accepted.status).toBe(200);
  const listing = (await accepted.json()) as {
    candidates: { id: string; decision: string; retracted: number | null }[];
  };
  expect(listing.candidates).toContainEqual(
    expect.objectContaining({ id: current.own.candidate, decision: 'accepted', retracted: null }),
  );

  await openConsent(page, current.own);
  const beforeReview = (await kernelNow()).length;
  await serverAction(page, () => page.getByRole('button', { name: en.statement_consent_open, exact: true }).click());
  await expect(page.getByText('River Ink', { exact: true })).toBeVisible();
  await expect(page.getByText(current.alice.agent.label, { exact: true })).toBeVisible();
  await expect(page.getByText(en.statement_consent_absent, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: en.statement_consent_share, exact: true })).toBeVisible();
  const advice = adviceRequests((await kernelNow()).slice(beforeReview), current.own);
  expect(advice).toHaveLength(1);
  expect(advice[0]?.responseStatus).toBe(200);
  expect(advice[0]?.authorization).toMatch(/^Bearer /);

  const beforeShare = (await kernelNow()).length;
  await confirm(page, 'disclose');
  await expect(page.getByText(en.statement_consent_shared, { exact: false })).toBeVisible();
  const shareTraffic = (await kernelNow()).slice(beforeShare);
  const disclosePath = `/v1/statements/${current.own.candidate}/disclose`;
  expect(posts(shareTraffic, disclosePath)).toHaveLength(1);
  expect(posts(shareTraffic, disclosePath)[0]?.authorization).toMatch(/^Bearer /);
  expect(
    shareTraffic.some(
      (request) =>
        request.method === 'GET' &&
        new URL(request.url, 'http://kernel.test').pathname === `/v1/subjects/${current.own.id}` &&
        request.authorization === null,
    ),
  ).toBe(true);
  expect(await publicStatement(current.own.id, current.own.property, current.own.candidate)).not.toBeNull();

  const beforePublic = (await kernelNow()).length;
  await serverAction(page, () =>
    page.getByRole('button', { name: en.statement_consent_refresh_public, exact: true }).click(),
  );
  expect(posts((await kernelNow()).slice(beforePublic), disclosePath)).toHaveLength(0);
  expect(
    posts((await kernelNow()).slice(beforePublic), `/v1/statements/${current.own.candidate}/retract`),
  ).toHaveLength(0);

  const bob = await current.auth.signIn('bob');
  const other = bob.context.pages()[0] ?? (await bob.context.newPage());
  other.setDefaultTimeout(30_000);
  await openConsent(other, current.own);
  await serverAction(other, () => other.getByRole('button', { name: en.statement_consent_open, exact: true }).click());
  const otherRetract = other.getByRole('button', { name: en.statement_consent_retract, exact: true });
  if ((await otherRetract.count()) > 0) {
    await confirm(other, 'retract');
    await expect(other.getByText(en.statement_consent_denied, { exact: true })).toBeVisible();
  } else {
    await expect(other.getByRole('button', { name: en.statement_consent_share, exact: true })).toHaveCount(0);
  }
  expect(await publicStatement(current.own.id, current.own.property, current.own.candidate)).not.toBeNull();

  const beforeRetract = (await kernelNow()).length;
  await confirm(page, 'retract');
  await expect(page.getByText(en.statement_consent_terminal, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: en.statement_consent_share, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.statement_consent_retract, exact: true })).toHaveCount(0);
  await expect(page.locator('[data-consent-part="assertion"]')).toHaveCount(0);
  const retractPath = `/v1/statements/${current.own.candidate}/retract`;
  expect(posts((await kernelNow()).slice(beforeRetract), retractPath)).toHaveLength(1);
  expect(await publicStatement(current.own.id, current.own.property, current.own.candidate)).toBeNull();

  const beforeRefresh = (await kernelNow()).length;
  await serverAction(page, () =>
    page.getByRole('button', { name: en.statement_consent_refresh_public, exact: true }).click(),
  );
  expect(posts((await kernelNow()).slice(beforeRefresh), retractPath)).toHaveLength(0);
  expect(posts((await kernelNow()).slice(beforeRefresh), disclosePath)).toHaveLength(0);

  await openConsent(page, current.sourced);
  await serverAction(page, () => page.getByRole('button', { name: en.statement_consent_open, exact: true }).click());
  await expect(page.getByText(en.statement_consent_sourced, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: en.statement_consent_share, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.statement_consent_retract, exact: true })).toHaveCount(0);
});

test('an uncertain website consent command retries the same native operation and key', async () => {
  const current = fixture!;
  const address = current.uncertain;
  const statementPath = `/v1/statements/${address.candidate}`;
  const disclosePath = `${statementPath}/disclose`;
  const alice = await current.auth.signIn('alice', { context: await current.auth.newContext('alice') });
  const page = alice.context.pages()[0] ?? (await alice.context.newPage());
  page.setDefaultTimeout(30_000);
  await openConsent(page, address);
  const review = page.getByRole('button', { name: en.statement_consent_open, exact: true });
  const share = page.getByRole('button', { name: en.statement_consent_share, exact: true });
  const retract = page.getByRole('button', { name: en.statement_consent_retract, exact: true });
  const confirmShare = page.getByRole('button', { name: en.statement_consent_confirm, exact: true });
  await current.stack.injectKernelFailureOnce({
    method: 'GET',
    path: `${statementPath}/consent`,
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/unavailable',
      title: 'Unavailable',
      status: 503,
      code: 'unavailable',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'none',
    }),
  });
  const beforeFailedAdvice = (await kernelNow()).length;
  await serverAction(page, () => review.click());
  const assertion = page.locator('[data-consent-part="assertion"]');
  await expect(assertion.getByText('Ink River Uncertain', { exact: true })).toBeVisible();
  await expect(assertion.getByText(current.alice.agent.label, { exact: true })).toBeVisible();
  await expect(page.getByText(en.statement_consent_actions_unavailable, { exact: true })).toBeVisible();
  await expect(share).toHaveCount(0);
  await expect(retract).toHaveCount(0);
  const failedAdviceTraffic = (await kernelNow()).slice(beforeFailedAdvice);
  const failedAdvice = adviceRequests(failedAdviceTraffic, address);
  expect(failedAdvice).toHaveLength(1);
  expect(failedAdvice[0]?.failure?.status).toBe(503);
  expect(posts(failedAdviceTraffic, disclosePath)).toHaveLength(0);
  expect(posts(failedAdviceTraffic, `${statementPath}/retract`)).toHaveLength(0);

  await openConsent(page, address);
  await serverAction(page, () => review.click());
  await share.click();
  const ownership = page.getByRole('checkbox', { name: en.statement_consent_own, exact: true });
  await ownership.click();
  await expect(confirmShare).toBeEnabled();
  await current.setStatementProposal(false);
  try {
    const beforeRevokedSubmit = (await kernelNow()).length;
    await serverAction(page, () => confirmShare.click());
    await expect(page.getByText(en.statement_consent_denied, { exact: true })).toBeVisible();
    const denied = posts((await kernelNow()).slice(beforeRevokedSubmit), disclosePath);
    expect(denied).toHaveLength(1);
    expect(denied[0]?.authorization).toMatch(/^Bearer /);
    expect(denied[0]?.responseStatus).toBe(403);
    await expect(page.locator('[data-consent-part="confirmation"]')).toHaveCount(0);
    await expect(assertion).toHaveCount(0);
    expect(await publicStatement(address.id, address.property, address.candidate)).toBeNull();
  } finally {
    await current.setStatementProposal(true);
  }

  await current.stack.injectKernelFailureOnce({
    method: 'POST',
    path: disclosePath,
    status: 503,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/unavailable',
      title: 'Unavailable',
      status: 503,
      code: 'unavailable',
      request_id: crypto.randomUUID(),
      retryable: true,
      effect_status: 'unknown',
    }),
  });
  await openConsent(page, address);
  await serverAction(page, () => review.click());
  const before = (await kernelNow()).length;
  await confirm(page, 'disclose');
  await expect(page.getByText(en.statement_consent_uncertain, { exact: false })).toBeVisible();
  const failed = posts((await kernelNow()).slice(before), disclosePath);
  expect(failed).toHaveLength(1);
  expect(failed[0]?.failure?.status).toBe(503);
  await serverAction(page, () => page.getByRole('button', { name: 'Retry confirmation', exact: true }).click());
  const retried = posts((await kernelNow()).slice(before), disclosePath);
  expect(retried).toHaveLength(2);
  expect(retried[1]?.idempotencyKey).toBe(retried[0]?.idempotencyKey);
  expect(retried[1]?.url).toBe(retried[0]?.url);
  await expect(page.getByText(en.statement_consent_shared, { exact: false })).toBeVisible();
});
