import { expect } from 'bun:test';
import { documentText, fromPlainText } from '@rezics/document';
import type { BrowserContext, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeKernelClient, readNativePost } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { createPublishAttachmentWorkBoard } from './publish-attachment-reply-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native Studio device draft');
const expectPage = browserExpect.configure({ timeout: 45_000 });
const heading = 'Draft on this device';
const unlock = 'Unlock device drafts';
const connectivityCookie = 'rezics_native_studio_connectivity';
const passphrase = 'Daily work follows the tide';
const baseTitle = 'The ferry schedule';
const baseText = 'The ferry waited at the harbor steps.';
const localTitle = 'The ferry schedule, device notes';
const localSuffix = ' Keep the extra stop.';
const offlineTitle = 'The ferry schedule, revised on this device';
const offlineSuffix = ' Pick up supplies at the pier.';
const remoteTitle = 'The ferry schedule, saved elsewhere';
const remoteSuffix = ' The captain instead chose the city dock.';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true, localShowcaseBoardCreation: true });
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

const headers = () => ({
  'content-type': 'application/json',
  'idempotency-key': JSON.stringify(crypto.randomUUID()),
});

async function setGrant(accountId: string, enabled: boolean) {
  const response = await stack.kernel(
    enabled ? '/v1/grants' : '/v1/grants:revoke',
    {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        resource: { route: PLATFORM_RESOURCE.route, id: PLATFORM_RESOURCE.id },
        subject: { kind: 'account', id: accountId },
        actions: ['gate:studio_device_drafts'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect(response.status, `Studio device recovery grant: ${await response.text()}`).toBe(enabled ? 201 : 200);
}

const studioEditor = (page: Page) => page.locator('.ProseMirror[contenteditable="true"]').last();
const paragraph = (page: Page) => studioEditor(page).locator('p[data-block-id]');
const studioTitle = (page: Page) => page.locator('input[data-studio-title="true"]');
const devicePanel = (page: Page) => page.getByRole('region', { name: heading, exact: true });

async function installStudioConnectivityHint(context: BrowserContext, origin: string) {
  // Loopback-only Chromium reports offline even when the allowlisted proxy can reach Web.
  // Keep the test's connectivity hint across closed tabs so the worker can reopen the shell offline.
  await context.addInitScript(
    ({ origin, cookie }) => {
      if (location.origin !== origin) return;
      Object.defineProperty(navigator, 'onLine', {
        get: () => !document.cookie.split(';').some((entry) => entry.trim() === `${cookie}=offline`),
      });
    },
    { origin, cookie: connectivityCookie },
  );
}

async function setStudioConnectivityHint(context: BrowserContext, origin: string, offline: boolean) {
  await context.addCookies([{ name: connectivityCookie, value: offline ? 'offline' : 'online', url: origin }]);
}

async function setStudioOffline(context: BrowserContext, origin: string, offline: boolean) {
  await context.setOffline(offline);
  await setStudioConnectivityHint(context, origin, offline);
  const studioPages = context.pages().filter((page) => new URL(page.url()).origin === origin);
  await Promise.all(
    studioPages.map((page) =>
      page.evaluate((offline) => window.dispatchEvent(new Event(offline ? 'offline' : 'online')), offline),
    ),
  );
}

async function addText(page: Page, suffix: string) {
  await paragraph(page).click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(suffix);
}

async function openStudio(context: BrowserContext, href: string) {
  const page = await context.newPage();
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  return page;
}

async function unlockStudio(page: Page) {
  const panel = devicePanel(page);
  await panel.getByRole('button', { name: unlock, exact: true }).click();
  await panel.getByLabel('Recovery passphrase', { exact: true }).fill(passphrase);
  await panel.getByRole('button', { name: unlock, exact: true }).click();
  return panel;
}

async function openOffline(context: BrowserContext, href: string) {
  const page = await context.newPage();
  const response = await page.goto(href, { waitUntil: 'domcontentloaded' });
  expect(response?.fromServiceWorker()).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expectPage(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  return page;
}

async function unlockOffline(page: Page, secret: string) {
  await page.getByLabel('Recovery passphrase', { exact: true }).fill(secret);
  await page.getByRole('button', { name: unlock, exact: true }).click();
}

nativeTest(
  'Studio reopens a closed device draft offline and preserves its original versions through native conflict and revocation',
  360_000,
  async () => {
    const { accountId } = await stack.authPersona('alice');
    await setGrant(accountId, true);
    const { boardId, conceptId } = await createPublishAttachmentWorkBoard(stack);
    const writer = nativeKernelClient(stack, 'alice');
    const created = await writer.threads.post(
      {
        boardId,
        title: baseTitle,
        body: fromPlainText(baseText, 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [conceptId],
        visibility: 'draft',
      },
      { headers: headers() },
    );
    expect(created.status).toBe(201);
    const postId = created.data?.thread.firstPost.id;
    if (!postId) throw new Error('Native Studio draft omitted its Post ID');
    const original = await readNativePost(writer, postId);
    const path = '/en/studio?' + new URLSearchParams({ postId });
    const studioHref = new URL(path, stack.web).href;
    const origin = new URL(studioHref).origin;
    const context = await auth.newContext('alice');

    try {
      await installStudioConnectivityHint(context, origin);
      // The browser reports offline before it actually loses the authenticated Web connection.
      await setStudioConnectivityHint(context, origin, true);
      const first = (await auth.signIn('alice', { returnTo: path, context })).continueOnPage();
      expect(await first.evaluate(() => navigator.onLine)).toBe(false);
      await expectPage(paragraph(first)).toHaveText(baseText);
      const block = await paragraph(first).getAttribute('data-block-id');
      if (!block) throw new Error('Native Studio editor omitted the original block ID');
      const panel = await unlockStudio(first);
      await expectPage(panel.getByRole('status')).toHaveText('Device draft protection is active.');
      await first.waitForFunction(async () => {
        const worker = await navigator.serviceWorker.getRegistration('/studio-offline/');
        return worker?.active?.state === 'activated';
      });
      await setStudioOffline(context, origin, true);
      await expectPage(panel.getByRole('status')).toContainText('Offline.');
      await studioTitle(first).fill(localTitle);
      await addText(first, localSuffix);
      await expectPage(paragraph(first)).toHaveText(baseText + localSuffix);
      await expectPage(panel.getByRole('status')).toContainText('Offline.');
      const recovery = panel.getByRole('link', { name: 'Open or bookmark the offline draft', exact: true });
      const offlineHref = new URL((await recovery.getAttribute('href')) ?? '', studioHref).href;
      expect(new URL(offlineHref).pathname).toBe('/studio-offline/');
      await first.close();

      const offline = await openOffline(context, offlineHref);
      await unlockOffline(offline, 'A distinct recovery phrase');
      await expectPage(offline.getByRole('status')).toHaveText('The recovery passphrase did not unlock this draft.');
      await expectPage(studioEditor(offline)).toHaveCount(0);
      await unlockOffline(offline, passphrase);
      const offlineEditorTitle = offline.getByLabel('Draft title', { exact: true });
      await expectPage(offlineEditorTitle).toHaveValue(localTitle);
      await expectPage(paragraph(offline)).toHaveText(baseText + localSuffix);
      await expectPage(paragraph(offline)).toHaveAttribute('data-block-id', block);
      await offlineEditorTitle.fill(offlineTitle);
      await addText(offline, offlineSuffix);
      await expectPage(paragraph(offline)).toHaveText(baseText + localSuffix + offlineSuffix);
      await expectPage(offline.getByRole('status')).toContainText('Offline.');
      await offline.close();
      expect(await readNativePost(writer, postId)).toMatchObject({
        revisionId: original.revisionId,
        sha256: original.sha256,
      });

      await setStudioOffline(context, origin, false);
      const remote = await openStudio(context, studioHref);
      await expectPage(paragraph(remote)).toHaveText(baseText);
      await studioTitle(remote).fill(remoteTitle);
      await addText(remote, remoteSuffix);
      await remote.getByRole('button', { name: 'Save draft', exact: true }).click();
      await expectPage(remote.getByText(/^Saved privately ·/u)).toBeVisible();
      const head = await readNativePost(writer, postId);
      expect(head.revisionId).not.toBe(original.revisionId);
      expect(documentText(head.body)).toBe(baseText + remoteSuffix);
      await remote.close();

      const resumed = await openStudio(context, studioHref);
      await expectPage(paragraph(resumed)).toHaveText(baseText + remoteSuffix);
      const comparison = await unlockStudio(resumed);
      await expectPage(studioTitle(resumed)).toHaveValue(offlineTitle);
      await expectPage(paragraph(resumed)).toHaveText(baseText + localSuffix + offlineSuffix);
      await expectPage(paragraph(resumed)).toHaveAttribute('data-block-id', block);
      await comparison.locator('summary', { hasText: 'Compare draft versions' }).click();
      for (const [label, title, text] of [
        ['Version you started from', baseTitle, baseText],
        ['Your unsent draft', offlineTitle, baseText + localSuffix + offlineSuffix],
        ['Latest saved version read', remoteTitle, baseText + remoteSuffix],
        ['Original saved version read', baseTitle, baseText],
      ] as const) {
        const version = comparison.getByRole('heading', { name: label, exact: true }).locator('xpath=..');
        await expectPage(version.getByText(title, { exact: true })).toBeVisible();
        await expectPage(version.getByText(text, { exact: true })).toBeVisible();
      }
      await expectPage(resumed.getByRole('button', { name: 'Save draft', exact: true })).toBeDisabled();
      expect(await readNativePost(writer, postId)).toMatchObject({ revisionId: head.revisionId, sha256: head.sha256 });

      const secondTab = await openStudio(context, studioHref);
      await expectPage(paragraph(secondTab)).toHaveText(baseText + remoteSuffix);
      await unlockStudio(secondTab);
      await expectPage(paragraph(secondTab)).toHaveText(baseText + localSuffix + offlineSuffix);
      await setGrant(accountId, false);
      await resumed.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expectPage(studioEditor(resumed)).toHaveCount(0);
      await expectPage(comparison.getByText(offlineTitle, { exact: true })).toHaveCount(0);
      // The other tab performs no reconnect or focus check during this denial.
      await expectPage(studioEditor(secondTab)).toHaveCount(0);
      await secondTab.close();
      await resumed.close();

      await setStudioOffline(context, origin, true);
      const revoked = await openOffline(context, offlineHref);
      await expectPage(revoked.getByText('This offline draft address is unavailable.', { exact: true })).toBeVisible();
      await expectPage(revoked.getByLabel('Recovery passphrase', { exact: true })).toHaveCount(0);
      await expectPage(revoked.getByLabel('Draft title', { exact: true })).toHaveCount(0);
      await revoked.close();

      await setStudioOffline(context, origin, false);
      // Retain the same private browser's IndexedDB and worker while replacing its native sign-in.
      await context.clearCookies();
      const other = (await auth.signIn('bob', { returnTo: path, context })).continueOnPage();
      await expectPage(other.getByRole('alert').filter({ hasText: /draft|document|studio/i })).toBeVisible();
      await expectPage(studioEditor(other)).toHaveCount(0);
      await expectPage(other.getByText(offlineTitle, { exact: true })).toHaveCount(0);
      await other.goto(offlineHref, { waitUntil: 'domcontentloaded' });
      await expectPage(other.getByRole('link', { name: 'Open Studio', exact: true })).toBeVisible();
      await expectPage(other.getByLabel('Recovery passphrase', { exact: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  },
  lifecycle,
);
