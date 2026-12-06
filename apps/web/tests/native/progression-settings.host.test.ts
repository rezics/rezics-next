import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { Pool } from 'pg';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { createEconomyLedger } from '../../../../services/kernel/src/economy/ledger.ts';
import { readFirstPostReceipt } from '../../../../services/kernel/src/incentive/first-post.ts';
import { bookFixtureDatabase } from '../../../../services/kernel/test/economy/fixtures/book-reconciliation-native.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { contributionProgressTrialFixture } from './progression-settings-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native contribution progress settings');
const { recipient, credit } = contributionProgressTrialFixture;
const progressPath = '/v1/contributionProgress';
const settingsPath = '/en/settings#account';
const definition = {
  key: 'first-approved-post',
  version: 1,
  title: 'First approved post',
  description: 'Publish your first post.',
  hidden: false,
  profileEligible: false,
  inboxEligible: false,
  approvedPosts: 1,
  adoptedCorrections: 0,
};
const boardTitle = 'First-post trial discussion';
const openingTitle = 'An opening for the contribution trial';
let stack: NativeWebStack;
let auth: NativeAuthStack;
let aliceId: string;
let bobId: string;

function command(body: object, authorization?: string): RequestInit {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': JSON.stringify(crypto.randomUUID()),
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  };
}

async function kernelJson<T>(path: string, status: number, init?: RequestInit, persona?: string): Promise<T> {
  const response = await stack.kernel(path, init, persona);
  const body = await response.text();
  expect(response.status, `${path}: ${body}`).toBe(status);
  return JSON.parse(body) as T;
}

async function publishOpening(authorization: string): Promise<string> {
  const { subject } = await kernelJson<{ subject: { id: string } }>(
    '/v1/subjects',
    201,
    command({ type: 'skos:Concept', labels: { en: boardTitle } }, authorization),
  );
  const { board } = await kernelJson<{ board: { id: string } }>(
    '/v1/audiences',
    201,
    command(
      { conceptId: subject.id, purpose: 'discussion', title: boardTitle, visibility: 'published' },
      authorization,
    ),
  );
  const { thread } = await kernelJson<{ thread: { id: string; firstPost: { id: string; authorId: string } } }>(
    '/v1/threads',
    201,
    command(
      {
        boardId: board.id,
        kind: 'discussion',
        title: openingTitle,
        body: fromPlainText('This opening was published in the native first-post trial.'),
        licence: 'CC-BY-4.0',
        subjectIds: [subject.id],
        visibility: 'published',
      },
      authorization,
    ),
  );
  const published = await kernelJson<{ thread: { firstPost: { id: string; authorId: string } } }>(
    `/v1/threads/${thread.id}`,
    200,
  );
  expect(published.thread.firstPost).toMatchObject({ id: thread.firstPost.id, authorId: aliceId });
  return thread.firstPost.id;
}

nativeBeforeAll(lifecycle, 900_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack({
    contributionProgressTrial: true,
    localShowcaseBoardCreation: true,
    observePersonalAccess: true,
  });
  const [alice, bob] = await Promise.all([stack.authPersona(recipient), stack.authPersona('bob')]);
  aliceId = alice.accountId;
  bobId = bob.accountId;
  expect(aliceId).not.toBe(bobId);
  await kernelJson(
    '/v1/grants',
    201,
    command({
      resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
      subject: { kind: 'account', id: aliceId },
      actions: ['gate:contribution_progress', 'gate:achievements', 'gate:economy', 'subject:create', 'board:create'],
      valid: '(,)',
    }),
    'governor',
  );

  await import(new URL('../../../../services/kernel/node_modules/reylo/src/register.js', import.meta.url).href);
  const { createAchievementDraft, publishAchievementDefinition } =
    await import('../../../../services/kernel/src/achievement/definitions.ts');
  const pool = new Pool({ connectionString: stack.databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    await createAchievementDraft(pool, definition);
    await publishAchievementDefinition(pool, { key: definition.key, version: definition.version });
    const ledger = createEconomyLedger(bookFixtureDatabase(pool), credit.bookId);
    expect(
      await ledger.provisionAssetProgram({
        id: credit.assetId,
        programId: credit.programId,
        issuanceSource: credit.issuanceSource,
        version: '1',
        scale: 0,
        transferable: false,
        supplyCap: credit.amount,
        redeemable: true,
        expiresAt: null,
      }),
    ).toMatchObject({ kind: 'ok' });
    expect(
      await ledger.enrollAssetProgramRecipient({
        accountId: aliceId,
        assetId: credit.assetId,
        issuanceSource: credit.issuanceSource,
      }),
    ).toMatchObject({ kind: 'ok' });

    const creator = await stack.authPersona(recipient, [
      'subject:create',
      'board:create',
      'thread:create',
      'context:read',
      'realm:read',
    ]);
    expect(creator.accountId).toBe(aliceId);
    const openingPostId = await publishOpening(creator.authorization);
    const done = { result: { status: 'succeeded', ownerReceiptId: browserExpect.any(String) } };
    await browserExpect
      .poll(() => readFirstPostReceipt(pool, aliceId), { timeout: 45_000 })
      .toMatchObject({
        accountId: aliceId,
        postId: openingPostId,
        actions: { xp: done, achievement: done, test_credit: done },
      });
  } finally {
    await pool.end();
  }
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
});
nativeAfterAll(lifecycle, 180_000);

async function openSettings(page: Page): Promise<void> {
  const response = await page.goto(stack.web + settingsPath, { waitUntil: 'commit', timeout: 120_000 });
  expect(response?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await browserExpect(page.locator('#account')).toBeVisible({ timeout: 30_000 });
}

nativeTest(
  'a real first-post recipient reads earned progress in Settings while another account stays closed',
  420_000,
  async () => {
    const alice = (await auth.signIn(recipient, { sessionOnly: true })).continueOnPage();
    await auth.settlePageApp();

    const beforeAlice = (await stack.sampleKernelRequests()).length;
    await openSettings(alice);
    const summary = alice.getByRole('region', { name: 'Contribution progress', exact: true });
    await browserExpect(summary).toBeVisible({ timeout: 30_000 });
    await browserExpect(summary.getByText('Level 2', { exact: true })).toBeVisible();
    await browserExpect(summary.getByText('100 XP', { exact: true })).toBeVisible();
    await browserExpect(summary.getByText('Opening post approved', { exact: true })).toBeVisible();
    await browserExpect(summary.getByText('+100 XP', { exact: true })).toBeVisible();
    const achievement = summary.getByRole('listitem').filter({ hasText: definition.title });
    await browserExpect(achievement.getByText('Unlocked', { exact: true })).toBeVisible();
    const testCredit = summary.getByRole('listitem').filter({ hasText: 'Test credit' });
    await browserExpect(testCredit.getByText('Issued', { exact: true })).toBeVisible();
    await browserExpect(testCredit.getByText(credit.amount, { exact: true })).toBeVisible();
    await browserExpect(summary.getByText(openingTitle, { exact: true })).toHaveCount(0);

    await browserExpect
      .poll(
        async () =>
          (await stack.sampleKernelRequests())
            .slice(beforeAlice)
            .some(
              (request) =>
                !request.fixtureRequest &&
                request.method === 'GET' &&
                request.url === progressPath &&
                request.responseStatus === 200 &&
                !!request.authorization &&
                request.access?.actorId === aliceId &&
                request.access.authenticated &&
                request.access.authorized,
            ),
        { timeout: 30_000 },
      )
      .toBe(true);

    await alice.context().close();
    await kernelJson(progressPath, 403, undefined, 'bob');
    const bob = (await auth.signIn('bob', { sessionOnly: true })).continueOnPage();
    await auth.settlePageApp();
    const beforeBob = (await stack.sampleKernelRequests()).length;
    await openSettings(bob);
    await browserExpect
      .poll(
        async () =>
          (await stack.sampleKernelRequests())
            .slice(beforeBob)
            .some(
              (request) =>
                !request.fixtureRequest &&
                request.method === 'GET' &&
                request.url === '/v1/platform/exposure' &&
                request.responseStatus === 200 &&
                request.access?.actorId === bobId,
            ),
        { timeout: 30_000 },
      )
      .toBe(true);
    await browserExpect(bob.getByRole('region', { name: 'Contribution progress', exact: true })).toHaveCount(0);
    await stack.syncKernelRequests();
    expect(
      (await stack.sampleKernelRequests())
        .slice(beforeBob)
        .filter(
          (request) => !request.fixtureRequest && request.url === progressPath && request.access?.actorId !== aliceId,
        ),
    ).toHaveLength(0);
  },
  lifecycle,
);
