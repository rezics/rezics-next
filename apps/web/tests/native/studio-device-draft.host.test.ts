import { expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { documentText, fromPlainText } from '@rezics/document';
import type { BrowserContext, Page, Route } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeKernelClient, readNativePost } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { createPublishAttachmentWorkPlace } from './publish-attachment-reply-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';
import { studioDraftSaved } from './studio-details.ts';
import { expectStudioController, stageStudioUpdate, type StudioGeneration } from './studio-offline-update-fixture.ts';

const lifecycle = new NativeTestLifecycle('native Studio device draft');
const expectPage = browserExpect.configure({ timeout: 45_000 });
const heading = 'Draft on this device';
const unlock = 'Unlock device drafts';
const connectivityCookie = 'rezics_native_studio_connectivity';
const deviceViewerKey = 'rezics:studio-device-viewer:v1';
const passphrase = 'Daily work follows the tide';
const baseTitle = 'The ferry schedule';
const baseText = 'The ferry waited at the harbor steps.';
const preparedTitle = 'The ferry schedule, prepared for recovery';
const localTitle = 'The ferry schedule, device notes';
const localSuffix = ' Keep the extra stop.';
const offlineTitle = 'The ferry schedule, revised on this device';
const offlineSuffix = ' Pick up supplies at the pier.';
const remoteTitle = 'The ferry schedule, saved elsewhere';
const remoteSuffix = ' The captain instead chose the city dock.';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true });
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
const studioTitle = (page: Page) => page.locator('[data-studio-title="true"]');
const devicePanel = (page: Page) => page.getByRole('region', { name: heading, exact: true });
const preparation = (page: Page) => devicePanel(page).locator('[data-slot="studio-device-offline-preparation"]');
const announcement = (page: Page) => preparation(page).locator('[aria-live="polite"]');
const retryPreparation = (page: Page) =>
  preparation(page).getByRole('button', { name: 'Retry offline preparation', exact: true });
const recoveryLink = (page: Page) =>
  devicePanel(page).getByRole('link', { name: 'Open or bookmark the offline draft', exact: true });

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

async function setStudioTransport(context: BrowserContext, origin: string, offline: boolean) {
  await context.setOffline(offline);
  const studioPages = context.pages().filter((page) => new URL(page.url()).origin === origin);
  await Promise.all(
    studioPages.map((page) =>
      page.evaluate((offline) => window.dispatchEvent(new Event(offline ? 'offline' : 'online')), offline),
    ),
  );
}

async function expectTransportCut(page: Page) {
  expect(
    await page.evaluate(() =>
      fetch(location.pathname + '?fixture-transport=' + crypto.randomUUID(), { cache: 'no-store' }).then(
        () => false,
        (error: unknown) => error instanceof TypeError,
      ),
    ),
  ).toBe(true);
}

async function addText(page: Page, suffix: string) {
  const block = paragraph(page);
  await block.click();
  // This fixture has one paragraph. Control+End reaches its text end across visual line wraps.
  await page.keyboard.press('Control+End');
  const atEnd = await block.evaluate((node) => {
    const selection = node.ownerDocument.getSelection();
    if (!selection?.isCollapsed || !selection.focusNode || !node.contains(selection.focusNode)) return false;
    const tail = node.ownerDocument.createRange();
    tail.selectNodeContents(node);
    tail.setStart(selection.focusNode, selection.focusOffset);
    return tail.toString() === '';
  });
  expect(atEnd, 'Chromium caret at the end of the fixture paragraph').toBe(true);
  await page.keyboard.insertText(suffix);
}

async function openStudio(context: BrowserContext, href: string) {
  const page = await context.newPage();
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  return page;
}

async function unlockStudio(page: Page) {
  await page.getByRole('button', { name: 'Draft actions', exact: true }).click();
  const panel = devicePanel(page);
  await panel.getByRole('button', { name: unlock, exact: true }).click();
  await panel.getByLabel('Recovery passphrase', { exact: true }).fill(passphrase);
  await panel.getByRole('button', { name: unlock, exact: true }).click();
  return panel;
}

async function openOffline(context: BrowserContext, href: string, onlineHint = false) {
  const page = await context.newPage();
  const response = await page.goto(href, { waitUntil: 'domcontentloaded' });
  expect(response?.fromServiceWorker()).toBe(true);
  expect(page.url()).toBe(href);
  expect(page.viewportSize()?.width).toBe(390);
  expect(await page.evaluate(() => navigator.onLine)).toBe(onlineHint);
  await expectPage(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  return page;
}

async function unlockOffline(page: Page, secret: string) {
  await page.getByLabel('Recovery passphrase', { exact: true }).fill(secret);
  await page.getByRole('button', { name: unlock, exact: true }).click();
}

type ObservedDeviceViewer = { accountId: string | null; authorizationEpoch: string | null; observedAt: number };

function observedDeviceViewer(page: Page): Promise<ObservedDeviceViewer | null> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), deviceViewerKey);
}

function setObservedDeviceViewer(page: Page, viewer: ObservedDeviceViewer) {
  return page.evaluate(({ key, viewer }) => localStorage.setItem(key, JSON.stringify(viewer)), {
    key: deviceViewerKey,
    viewer,
  });
}

async function expectStudioRead(page: Page, origin: string, ...terms: string[]) {
  const response = await page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      const payload = url.searchParams.get('payload');
      return (
        url.origin === origin &&
        url.pathname.startsWith('/_serverFn/') &&
        response.request().method() === 'GET' &&
        payload !== null &&
        terms.every((term) => payload.includes(term))
      );
    },
    { timeout: 45_000 },
  );
  expect(response.status()).toBe(200);
  expect(await response.headerValue('cache-control')).toBe('private, no-store');
  expect(response.fromServiceWorker()).toBe(false);
  return response;
}

async function expectNoOfflineUnlock(page: Page) {
  await expectPage(page.getByLabel('Recovery passphrase', { exact: true })).toHaveCount(0);
  await expectPage(page.getByLabel('Draft title', { exact: true })).toHaveCount(0);
  await expectPage(studioEditor(page)).toHaveCount(0);
}

async function reconnectStudio(updating: Page, recovered: Page, origin: string) {
  await setStudioTransport(updating.context(), origin, false);
  await expectPage(recovered.getByRole('link', { name: 'Open Studio', exact: true })).toBeVisible();
  await expectNoOfflineUnlock(recovered);
  console.info('Studio reconnect locked the standalone draft');
  await recovered.close();
  await updating.bringToFront();
  expect(await updating.evaluate(() => navigator.onLine)).toBe(true);
}

async function sealedDraftDigest(page: Page, href: string) {
  const scope = new URLSearchParams(new URL(href).hash.slice(1));
  const address = JSON.stringify(
    ['accountId', 'authorizationEpoch', 'projectId', 'postId'].map((name) => scope.get(name)),
  );
  const key = createHash('sha256')
    .update(JSON.stringify(['rezics-studio-device-draft', address]))
    .digest('hex');
  return page.evaluate(async (key) => {
    const row = await new Promise<{ ciphertext: ArrayBuffer } | undefined>((resolve, reject) => {
      const open = indexedDB.open('rezics-studio-device-drafts');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const store = db.transaction('drafts').objectStore('drafts');
        const read = store.get(key);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
        db.close();
      };
    });
    const ciphertext = row?.ciphertext;
    if (!(ciphertext instanceof ArrayBuffer) || ciphertext.byteLength <= 16)
      throw new Error('Expected an encrypted Studio draft at the bookmarked address');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', ciphertext)));
  }, key);
}

async function openRecoveredDraft(context: BrowserContext, href: string, block: string, version: StudioGeneration) {
  const page = await openOffline(context, href);
  await expectStudioController(page, version);
  await expectPage(studioEditor(page)).toHaveCount(0);
  await unlockOffline(page, passphrase);
  await expectPage(page.getByLabel('Draft title', { exact: true })).toHaveValue(offlineTitle);
  await expectPage(paragraph(page)).toHaveText(baseText + localSuffix + offlineSuffix);
  await expectPage(paragraph(page)).toHaveAttribute('data-block-id', block);
  await page.locator('summary', { hasText: 'Compare draft versions' }).click();
  const base = page.getByRole('heading', { name: 'Version you started from', exact: true }).locator('xpath=..');
  await expectPage(base.getByText(baseTitle, { exact: true })).toBeVisible();
  await expectPage(base.getByText(baseText, { exact: true })).toBeVisible();
  return page;
}

nativeTest(
  'Studio reopens one device draft across offline updates and preserves its original versions through native conflict and revocation',
  420_000,
  async () => {
    const { accountId } = await stack.authPersona('alice');
    await setGrant(accountId, true);
    const { placeId, conceptId } = await createPublishAttachmentWorkPlace(stack);
    const writer = nativeKernelClient(stack, 'alice');
    const created = await writer.threads.post(
      {
        placeId,
        title: baseTitle,
        body: fromPlainText(baseText, 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [conceptId],
        visibility: 'draft',
      },
      { headers: headers() },
    );
    expect(created.status).toBe(201);
    expect(created.data?.thread).toMatchObject({ placeId, visibility: 'draft', subjectIds: [conceptId] });
    const postId = created.data?.thread.firstPost.id;
    if (!postId) throw new Error('Native Studio draft omitted its Post ID');
    const original = await readNativePost(writer, postId);
    const path = '/en/studio?' + new URLSearchParams({ postId });
    const studioHref = new URL(path, stack.web).href;
    const origin = new URL(studioHref).origin;
    const update = await stageStudioUpdate(origin);
    const context = await auth.newContext('alice', {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });

    try {
      await installStudioConnectivityHint(context, origin);
      // The browser reports offline before it actually loses the authenticated Web connection.
      await setStudioConnectivityHint(context, origin, true);
      const first = (await auth.signIn('alice', { returnTo: path, context })).continueOnPage();
      expect(await first.evaluate(() => navigator.onLine)).toBe(false);
      expect(first.viewportSize()?.width).toBe(390);
      await expectPage(paragraph(first)).toHaveText(baseText);
      const block = await paragraph(first).getAttribute('data-block-id');
      if (!block) throw new Error('Native Studio editor omitted the original block ID');
      const [grant, exactHead, panel] = await Promise.all([
        expectStudioRead(first, origin, accountId, 'studio_device_drafts'),
        expectStudioRead(first, origin, accountId, postId, 'deviceRecovery'),
        unlockStudio(first),
      ]);
      expect(await grant.text()).toContain('"available"');
      expect(await exactHead.text()).toContain(original.revisionId);
      expect(await first.evaluate(() => navigator.onLine)).toBe(false);
      await expectPage(panel.getByRole('status')).toHaveText('Device draft protection is active.');
      await update.expectHeld(first);
      await expectPage(announcement(first)).toHaveText('Preparing the offline editor…');
      await studioTitle(first).fill(preparedTitle);
      await expectPage(panel.getByRole('status')).toHaveText('Device draft protection is active.');
      const recovery = recoveryLink(first);
      await expectPage(recovery).toHaveCount(0);
      update.interrupt();
      await expectPage(announcement(first)).toHaveText('The offline editor could not be prepared.');
      await expectPage(recovery).toHaveCount(0);
      await expectPage(studioTitle(first)).toHaveValue(preparedTitle);
      await update.expectFailed(first);
      update.restoreEntry();
      await retryPreparation(first).tap();
      await expectPage(announcement(first)).toHaveText('The offline editor is ready.');
      await update.expectReady(first);
      await expectPage(recovery).toBeVisible();
      const bookmark = await recovery.getAttribute('href');
      if (!bookmark) throw new Error('Native Studio recovery link omitted its address');
      const bookmarkUrl = new URL(bookmark, studioHref);
      expect(bookmarkUrl.origin).toBe(origin);
      expect(bookmarkUrl.pathname).toBe('/studio-offline/');
      expect(new URLSearchParams(bookmarkUrl.hash.slice(1)).get('postId')).toBe(postId);
      const offlineHref = bookmarkUrl.href;
      await setStudioConnectivityHint(context, origin, false);
      await setStudioTransport(context, origin, true);
      expect(await first.evaluate(() => navigator.onLine)).toBe(true);
      await expectTransportCut(first);
      await expectPage(panel.getByRole('status')).toContainText('Offline.');
      await expectPage(recovery).toBeVisible();
      await expectPage(recovery).toHaveAttribute('href', bookmark);
      await studioTitle(first).fill(localTitle);
      await addText(first, localSuffix);
      await expectPage(paragraph(first)).toHaveText(baseText + localSuffix);
      await expectPage(panel.getByRole('status')).toContainText('Offline.');
      await expectPage(first.getByRole('button', { name: 'Save draft', exact: true })).toBeDisabled();
      await expectPage(recovery).toBeVisible();
      await expectPage(recovery).toHaveAttribute('href', bookmark);
      await first.close();

      // The standalone shell still requires an offline hint and an explicit passphrase.
      const onlineHintShell = await openOffline(context, offlineHref, true);
      await expectPage(onlineHintShell.getByRole('link', { name: 'Open Studio', exact: true })).toBeVisible();
      await expectNoOfflineUnlock(onlineHintShell);
      await onlineHintShell.close();
      await setStudioConnectivityHint(context, origin, true);

      const offline = await openOffline(context, offlineHref);
      await expectStudioController(offline, update.active);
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

      const epochControl = await openOffline(context, offlineHref);
      const aliceViewer = await observedDeviceViewer(epochControl);
      if (!aliceViewer || aliceViewer.accountId !== accountId || !aliceViewer.authorizationEpoch)
        throw new Error('Native Studio did not record Alice’s admitted device epoch');
      expect(new URLSearchParams(new URL(offlineHref).hash.slice(1)).get('authorizationEpoch')).toBe(
        aliceViewer.authorizationEpoch,
      );
      // Simulate a newer local observation without touching the saved row or revoking the native account.
      const newerViewer = {
        ...aliceViewer,
        authorizationEpoch: String(BigInt(aliceViewer.authorizationEpoch) + 1n),
      };
      await setObservedDeviceViewer(epochControl, newerViewer);
      await epochControl.close();

      const staleEpoch = await openOffline(context, offlineHref);
      expect(await observedDeviceViewer(staleEpoch)).toEqual(newerViewer);
      await expectPage(
        staleEpoch.getByText('This offline draft address is unavailable.', { exact: true }),
      ).toBeVisible();
      await expectNoOfflineUnlock(staleEpoch);
      await setObservedDeviceViewer(staleEpoch, aliceViewer);
      await staleEpoch.close();

      const restored = await openRecoveredDraft(context, offlineHref, block, update.active);
      await restored.close();

      await setStudioTransport(context, origin, false);
      const updating = await openStudio(context, studioHref);
      await expectPage(paragraph(updating)).toHaveText(baseText);
      const sealed = await sealedDraftDigest(updating, offlineHref);
      update.publish();
      await unlockStudio(updating);
      await update.expectHeld(updating);
      const link = recoveryLink(updating);
      const status = announcement(updating);
      await expectPage(status).toHaveText('The offline editor is ready. Downloading an update…');
      await expectPage(link).toBeVisible();
      await expectPage(link).toHaveAttribute('href', bookmark);
      await expectPage(paragraph(updating)).toHaveText(baseText + localSuffix + offlineSuffix);
      // Refuse new network requests without cancelling the in-flight response that must deliver the 503.
      const disconnected = (route: Route) => route.abort('internetdisconnected');
      await context.route('**/*', disconnected);
      let held: Page;
      try {
        await expectTransportCut(updating);
        held = await openRecoveredDraft(context, offlineHref, block, update.active);
        await expectPage(status).toHaveText('The offline editor is ready. Downloading an update…');
      } finally {
        await context.unroute('**/*', disconnected);
      }
      // Refocusing Studio triggers a document session read. Restore transport before returning to that tab.
      await held.close();
      update.interrupt();
      const failed = 'The offline editor is ready. The update could not be installed.';
      const retry = retryPreparation(updating);
      await expectPage(status).toHaveText(failed);
      await update.expectFailed(updating);
      await expectPage(link).toBeVisible();
      await expectPage(link).toHaveAttribute('href', bookmark);
      await expectPage(retry).toBeVisible();
      await setStudioTransport(context, origin, true);
      await expectTransportCut(updating);
      await expectPage(devicePanel(updating).getByRole('status')).toContainText('Offline.');
      const recovered = await openRecoveredDraft(context, offlineHref, block, update.active);

      // Observe both private reads before reconnect. Let the phone return to the original Studio tab
      // as soon as the standalone editor locks, even if the browser deferred a background read.
      await expectPage(devicePanel(updating).getByRole('status')).toContainText('Offline.');
      await setStudioConnectivityHint(context, origin, false);
      await Promise.all([
        expectStudioRead(updating, origin, accountId, 'studio_device_drafts').then(async (response) => {
          expect(await response.text()).toContain('"available"');
          console.info('Studio reconnect confirmed the account grant');
        }),
        expectStudioRead(updating, origin, accountId, postId, 'deviceRecovery').then(async (response) => {
          expect(await response.text()).toContain(original.revisionId);
          console.info('Studio reconnect confirmed the original draft revision');
        }),
        reconnectStudio(updating, recovered, origin),
      ]);
      await expectPage(devicePanel(updating).getByRole('status')).toHaveText('Device draft protection is active.');
      await expectPage(status).toHaveText(failed);
      await expectPage(link).toHaveAttribute('href', bookmark);
      await expectPage(retry).toBeVisible();
      await expectPage(retry).toBeEnabled();
      console.info('Studio reconnect retained the failed update and enabled Retry');
      update.restoreEntry();
      await retry.tap();
      await expectPage(status).toHaveText('The offline editor is ready.');
      await update.expectReady(updating);
      await expectPage(link).toHaveAttribute('href', bookmark);
      await expectPage(paragraph(updating)).toHaveText(baseText + localSuffix + offlineSuffix);
      expect(await sealedDraftDigest(updating, offlineHref)).toEqual(sealed);
      await updating.close();
      await setStudioConnectivityHint(context, origin, true);
      await setStudioTransport(context, origin, true);
      const replacement = await openRecoveredDraft(context, offlineHref, block, update.candidate);
      await replacement.close();
      expect(await readNativePost(writer, postId)).toMatchObject({
        revisionId: original.revisionId,
        sha256: original.sha256,
      });

      await setStudioTransport(context, origin, false);
      const aliceCookies = await context.cookies();
      // Replace the real sign-in in the same profile while retaining Alice's worker and IndexedDB.
      await context.clearCookies();
      await setStudioConnectivityHint(context, origin, true);
      const bob = await stack.authPersona('bob');
      const other = (await auth.signIn('bob', { returnTo: path, context })).continueOnPage();
      await expectPage(other.getByRole('alert').filter({ hasText: /draft|document|studio/i })).toBeVisible();
      await expectPage(studioEditor(other)).toHaveCount(0);
      await expectPage(other.getByText(offlineTitle, { exact: true })).toHaveCount(0);
      await expectPage
        .poll(() => observedDeviceViewer(other))
        .toMatchObject({ accountId: bob.accountId, authorizationEpoch: null });
      const bobViewer = await observedDeviceViewer(other);
      if (bobViewer?.accountId !== bob.accountId) throw new Error('Native Studio did not observe Bob’s sign-in');
      // Hold the epoch equal to Alice's to make account the only mismatched unlock coordinate.
      const otherViewer = { ...bobViewer, authorizationEpoch: aliceViewer.authorizationEpoch };
      await setObservedDeviceViewer(other, otherViewer);
      await other.close();
      await setStudioTransport(context, origin, true);
      const wrongAccount = await openOffline(context, offlineHref);
      expect(await observedDeviceViewer(wrongAccount)).toEqual(otherViewer);
      await expectPage(
        wrongAccount.getByText('This offline draft address is unavailable.', { exact: true }),
      ).toBeVisible();
      await expectNoOfflineUnlock(wrongAccount);
      await wrongAccount.close();

      await setStudioTransport(context, origin, false);
      await context.clearCookies();
      await context.addCookies(aliceCookies);
      const remote = await openStudio(context, studioHref);
      expect(await remote.evaluate(() => navigator.onLine)).toBe(false);
      await expectPage(paragraph(remote)).toHaveText(baseText);
      await studioTitle(remote).fill(remoteTitle);
      await addText(remote, remoteSuffix);
      await remote.getByRole('button', { name: 'Save draft', exact: true }).click();
      await expectPage(studioDraftSaved(remote, remoteTitle)).toBeVisible();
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
      expect(await resumed.evaluate(() => navigator.onLine)).toBe(false);
      await setGrant(accountId, false);
      const [denial] = await Promise.all([
        expectStudioRead(resumed, origin, accountId, 'studio_device_drafts'),
        resumed.evaluate(() => window.dispatchEvent(new Event('focus'))),
      ]);
      expect(await denial.text()).toContain('"denied"');
      await expectPage(studioEditor(resumed)).toHaveCount(0);
      await expectPage(comparison.getByText(offlineTitle, { exact: true })).toHaveCount(0);
      await expectPage(resumed.getByRole('link', { name: 'Open or bookmark the offline draft' })).toHaveCount(0);
      // The other tab performs no reconnect or focus check during this denial.
      await expectPage(studioEditor(secondTab)).toHaveCount(0);
      await secondTab.close();
      await resumed.close();

      await setStudioTransport(context, origin, true);
      const revoked = await openOffline(context, offlineHref);
      expect(await observedDeviceViewer(revoked)).toMatchObject({
        accountId,
        authorizationEpoch: aliceViewer.authorizationEpoch,
      });
      await expectPage(revoked.getByText('This offline draft address is unavailable.', { exact: true })).toBeVisible();
      await expectNoOfflineUnlock(revoked);
      await revoked.close();
    } finally {
      update.close();
      await context.close();
    }
  },
  lifecycle,
);
