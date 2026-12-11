import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Pool } from 'pg';
import { expect as browserExpect } from 'playwright/test';
import type { Page, Response as BrowserResponse } from 'playwright';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native private achievements');
const definition = {
  key: 'native-inbox-achievement',
  version: 1,
  title: 'Native trial contributor',
  description: 'A badge for the private achievement trial.',
  hidden: false,
  profileEligible: true,
  inboxEligible: true,
  approvedPosts: 1,
  adoptedCorrections: 0,
};
const evidenceReference = crypto.randomUUID();
const noticeTitle = `Achievement earned · ${definition.title}`;
let stack: NativeWebStack;
let auth: NativeAuthStack;
let memberId: string;
let profilePath: string;

async function kernelJson<T>(path: string, status: number, persona?: string, init?: RequestInit): Promise<T> {
  const response = await stack.kernel(path, init, persona);
  const body = await response.text();
  expect(response.status, `${path}: ${body}`).toBe(status);
  return JSON.parse(body) as T;
}

function kernelCommand<T>(path: string, status: number, persona: string, body: unknown): Promise<T> {
  return kernelJson(path, status, persona, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
    body: JSON.stringify(body),
  });
}

async function exactProfilePath(handle: string) {
  expect(handle).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
  const { accounts } = await kernelJson<{ accounts: { id: string; handle: string }[] }>(
    `/v1/accounts?handle=${encodeURIComponent(handle)}`,
    200,
  );
  expect(accounts).toMatchObject([{ id: memberId, handle }]);
  return `/en/@${encodeURIComponent(handle)}`;
}

nativeBeforeAll(lifecycle, 600_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
  const member = await stack.authPersona('alice');
  memberId = member.accountId;
  const identities = await kernelJson<{ accounts: { id: string; handle: string }[] }>(
    `/v1/accounts?ids=${encodeURIComponent(memberId)}`,
    200,
  );
  expect(identities.accounts).toHaveLength(1);
  const account = identities.accounts[0]!;
  expect(account.id).toBe(memberId);
  profilePath = await exactProfilePath(account.handle);
  await kernelCommand('/v1/grants', 201, 'governor', {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: memberId },
    actions: ['gate:achievements'],
    valid: '(,)',
  });

  // Prepare a controlled award through the native owner port on this stack's isolated database.
  // This journey covers browser disclosure and settings, with source replay covered by the Kernel suite.
  await import(new URL('../../../../services/kernel/node_modules/reylo/src/register.js', import.meta.url).href);
  const { createAchievementDraft, publishAchievementDefinition } =
    await import('../../../../services/kernel/src/achievement/definitions.ts');
  const { recordAchievementEvidence } = await import('../../../../services/kernel/src/achievement/award.ts');
  const pool = new Pool({ connectionString: stack.databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const version = { key: definition.key, version: definition.version };
    await createAchievementDraft(pool, definition);
    await publishAchievementDefinition(pool, version);
    const earned = await recordAchievementEvidence(pool, {
      accountId: memberId,
      source: 'approved-post',
      sourceId: evidenceReference,
      eventId: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      profileSafe: true,
    });
    expect(earned.unlocks).toEqual([version]);
  } finally {
    await pool.end();
  }
});
nativeAfterAll(lifecycle, 180_000);

async function open(page: Page, path: string) {
  const response = await page.goto(stack.web + path, { waitUntil: 'domcontentloaded' });
  expect(response?.status(), path).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return response!;
}

async function observedDeniedRead(from: number, path: string) {
  await browserExpect
    .poll(
      async () => {
        const requests = await stack.sampleKernelRequests();
        return requests
          .slice(from)
          .some(
            (request) =>
              !request.fixtureRequest &&
              request.method === 'GET' &&
              request.url === path &&
              request.responseStatus === 403 &&
              !!request.authorization,
          );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

nativeTest(
  'a signed-in trial member opens achievements from the inbox and controls profile and inbox disclosure',
  300_000,
  async () => {
    const member = (await auth.signIn('alice', { sessionOnly: true })).continueOnPage();
    const other = (await auth.signIn('bob', { sessionOnly: true })).continueOnPage();
    await auth.settlePageApp();
    expect(await kernelJson('/v1/achievements/notices', 200, 'alice')).toEqual([]);
    const beforeMemberInbox = (await stack.sampleKernelRequests()).length;
    const actions: Promise<{ status: number; states: string[]; stages: string[] }>[] = [];
    const observeAction = (response: BrowserResponse) => {
      if (!new URL(response.url()).pathname.startsWith('/_serverFn/')) return;
      actions.push(
        response.text().then(
          (body) => ({
            status: response.status(),
            states: ['ready', 'denied', 'unavailable'].filter((state) => body.includes(JSON.stringify(state))),
            stages: ['session', 'reader-origin', 'kernel-origin', 'kernel-request', 'member-page'].filter((stage) =>
              body.includes(JSON.stringify(stage)),
            ),
          }),
          () => ({ status: response.status(), states: [], stages: [] }),
        ),
      );
    };
    member.on('response', observeAction);
    await open(member, '/en/inbox');
    const achievementLink = member.getByRole('link', { name: 'View your achievements', exact: true });
    try {
      await browserExpect(achievementLink).toBeVisible({ timeout: 30_000 });
    } catch (error) {
      const requests = (await stack.sampleKernelRequests()).slice(beforeMemberInbox);
      const notices = requests.filter(({ url }) => url === '/v1/achievements/notices');
      console.info(
        'Achievement inbox routing observation',
        JSON.stringify({
          actions: await Promise.all(actions),
          notices: notices.map((request) => ({
            status: request.responseStatus,
            authorized: !!request.authorization,
            expectedActor: request.access?.actorId === memberId,
          })),
          ordinaryInboxReached: requests.some(
            (request) =>
              !request.fixtureRequest &&
              request.url.includes('/notifications') &&
              request.responseStatus === 200 &&
              !!request.authorization,
          ),
        }),
      );
      throw error;
    } finally {
      member.off('response', observeAction);
    }
    await browserExpect(member.getByText(noticeTitle, { exact: true })).toHaveCount(0);
    await achievementLink.click();
    await member.waitForURL(stack.web + '/en/achievements');

    const earned = member
      .getByRole('listitem')
      .filter({ has: member.getByRole('heading', { name: definition.title }) });
    await browserExpect(earned.getByText('Earned', { exact: true })).toBeVisible({ timeout: 30_000 });
    await earned.getByText('Evidence and history', { exact: true }).click();
    await browserExpect(earned.getByText(evidenceReference, { exact: true })).toBeVisible();

    await earned.getByText('Display settings', { exact: true }).click();
    const showProfile = earned.getByRole('checkbox', { name: 'Show on my profile', exact: true });
    const showInbox = earned.getByRole('checkbox', { name: 'Show in my inbox', exact: true });
    await browserExpect(showProfile).not.toBeChecked();
    await browserExpect(showInbox).not.toBeChecked();
    await showProfile.click();
    await showInbox.click();
    await earned.getByRole('button', { name: 'Save display settings', exact: true }).click();
    await browserExpect(earned.getByText('Display settings saved.', { exact: true })).toBeVisible();
    const notices = await kernelJson('/v1/achievements/notices', 200, 'alice');
    expect(notices).toEqual([
      {
        id: expect.any(String),
        key: definition.key,
        version: definition.version,
        proofId: expect.stringMatching(/^[0-9a-f]{64}$/),
        title: definition.title,
        description: definition.description,
        earnedAt: expect.any(String),
      },
    ]);

    await open(member, '/en/inbox');
    await browserExpect(member.getByText(noticeTitle, { exact: true })).toBeVisible({ timeout: 30_000 });
    await browserExpect(member.getByText(evidenceReference, { exact: true })).toHaveCount(0);
    const viewProof = member.getByRole('link', { name: `View achievement proof for ${definition.title}`, exact: true });
    await browserExpect(viewProof).toBeVisible();
    const proofHref = await viewProof.getAttribute('href');
    const proofUrl = new URL(proofHref!, stack.web);
    expect(proofUrl.pathname).toBe('/en/achievements');
    expect(Object.fromEntries(proofUrl.searchParams)).toEqual({
      key: definition.key,
      version: String(definition.version),
      proofId: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(proofUrl.href).not.toContain(evidenceReference);
    await viewProof.click();
    await member.waitForURL(proofUrl.href);
    await browserExpect(member.getByRole('heading', { name: definition.title, exact: true })).toBeVisible();
    await browserExpect(member.getByText(evidenceReference, { exact: true })).toBeVisible();
    const beforeMemberProfile = (await stack.sampleKernelRequests()).length;
    const profile = await open(member, profilePath).catch(async (error) => {
      const profileRequests = (await stack.sampleKernelRequests())
        .slice(beforeMemberProfile)
        .filter(({ url }) => url.startsWith('/v1/pages:read') || url.startsWith('/v1/accounts?'))
        .map(({ method, url, responseStatus }) => ({ method, path: url.split('?')[0], status: responseStatus }));
      console.info('Achievement profile routing observation', JSON.stringify(profileRequests));
      throw error;
    });
    expect(await profile.text()).not.toContain(definition.title);
    await browserExpect(
      member.getByRole('region', { name: 'Achievements', exact: true }).getByText(definition.title, { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await browserExpect(member.getByText(evidenceReference, { exact: true })).toHaveCount(0);

    const beforeOtherProfile = (await stack.sampleKernelRequests()).length;
    await open(other, profilePath);
    await observedDeniedRead(beforeOtherProfile, `/v1/achievements/profile/${memberId}`);
    await browserExpect(other.getByRole('region', { name: 'Achievements', exact: true })).toHaveCount(0);
    await browserExpect(other.getByText(evidenceReference, { exact: true })).toHaveCount(0);

    const beforeOtherInbox = (await stack.sampleKernelRequests()).length;
    await open(other, '/en/inbox');
    await observedDeniedRead(beforeOtherInbox, '/v1/achievements/notices');
    await browserExpect(other.getByRole('link', { name: 'View your achievements', exact: true })).toHaveCount(0);
    await browserExpect(other.getByText(noticeTitle, { exact: true })).toHaveCount(0);
    await open(other, proofUrl.pathname + proofUrl.search);
    await browserExpect(other.getByText('This achievement proof is unavailable.', { exact: true })).toBeVisible();
    await browserExpect(other.getByText(evidenceReference, { exact: true })).toHaveCount(0);

    await open(member, '/en/achievements');
    const currentAward = member.getByRole('listitem').filter({
      has: member.getByRole('heading', { name: definition.title }),
    });
    await currentAward.getByText('Display settings', { exact: true }).click();
    await browserExpect(currentAward.getByRole('checkbox', { name: 'Show in my inbox', exact: true })).toBeChecked();
    await currentAward.getByRole('checkbox', { name: 'Show in my inbox', exact: true }).click();
    await currentAward.getByRole('button', { name: 'Save display settings', exact: true }).click();
    await browserExpect(currentAward.getByText('Display settings saved.', { exact: true })).toBeVisible();
    expect(await kernelJson('/v1/achievements/notices', 200, 'alice')).toEqual([]);
    expect(await kernelJson(`/v1/achievements/profile/${memberId}`, 200, 'alice')).toEqual([
      {
        key: definition.key,
        title: definition.title,
        description: definition.description,
        earnedAt: expect.any(String),
      },
    ]);
    await open(member, '/en/inbox');
    await browserExpect(member.getByRole('link', { name: 'View your achievements', exact: true })).toBeVisible();
    await browserExpect(member.getByText(noticeTitle, { exact: true })).toHaveCount(0);
    await open(member, proofUrl.pathname + proofUrl.search);
    await browserExpect(member.getByText('This achievement proof is unavailable.', { exact: true })).toBeVisible();
    await browserExpect(member.getByText(evidenceReference, { exact: true })).toHaveCount(0);
  },
  lifecycle,
);
