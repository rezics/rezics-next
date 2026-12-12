import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect } from 'bun:test';
import { documentPhotoAlts, documentText, fromPlainText, parseDocument } from '@rezics/document';
import type { APIRequestContext, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { createNativePrivateAttachmentFixture } from './native-private-attachment-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const timeout = 600_000;

let originalImage: Buffer;
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

type NativeAttachment = {
  id: string;
  state: string;
  byteCount: number;
  sha256: string | null;
  containerId: string;
  uploaderId: string;
  reservationRequestId: string;
};

async function readAttachment(stack: NativeWebStack, id: string): Promise<NativeAttachment> {
  const response = await stack.kernel(`/v1/media/${id}`, undefined, 'alice');
  expect(response.status).toBe(200);
  return ((await response.json()) as { media: NativeAttachment }).media;
}

function jwtClaims(authorization: string | null): Record<string, unknown> {
  const token = authorization?.match(/^Bearer [^.]+\.([^.]+)\./)?.[1];
  if (!token) throw new Error('Worker did not use a bearer token for the native media request');
  return JSON.parse(Buffer.from(token, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function insertImage(page: Page, name: string, alt: string) {
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert image', exact: true });
  await dialog.getByLabel('Choose image file', { exact: true }).setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: originalImage,
  });
  await dialog.getByLabel('Alt text', { exact: true }).fill(alt);
  const origin = new URL(page.url()).origin;
  const [reserved, uploaded] = await Promise.all([
    page.waitForResponse((response) => response.url() === `${origin}/media` && response.request().method() === 'POST'),
    page.waitForResponse(
      (response) => /^\/media\/[^/]+$/.test(new URL(response.url()).pathname) && response.request().method() === 'PUT',
    ),
    dialog.getByRole('button', { name: 'Insert image', exact: true }).click(),
  ]);
  expect(reserved.status()).toBe(201);
  const { media } = (await reserved.json()) as { media: { id: string } };
  expect(uploaded.url()).toBe(`${origin}/media/${media.id}`);
  expect(uploaded.status()).toBe(200);
  // The editor inserts the image only once native processing reports it available.
  await browserExpect(page.getByRole('img', { name: alt, exact: true })).toBeVisible({ timeout: 60_000 });
  return media.id;
}

describe('native private attachment flow', () => {
  const lifecycle = new NativeTestLifecycle('native private attachment authoring');
  let stack: NativeWebStack;
  let auth: NativeAuthStack;
  let fixture: Awaited<ReturnType<typeof createNativePrivateAttachmentFixture>>;

  nativeBeforeAll(lifecycle, timeout, async () => {
    originalImage = await readFile(resolve(import.meta.dir, '../../public/cards/default.png'));
    stack = await startNativeWebStack();
    auth = await startAuthStack(stack);
    fixture = await createNativePrivateAttachmentFixture(stack);
  });

  nativeAfterAll(lifecycle, timeout);

  nativeTest(
    'served composer publishes a private image and every download uses current native authorization',
    timeout,
    publishPrivateAttachment,
    lifecycle,
  );

  async function publishPrivateAttachment() {
    const alice = await auth.signIn('alice');
    expect((await alice.requestHeaders()).some((headers) => headers.has('authorization'))).toBe(false);
    const page = alice.continueOnPage();
    const mediaStatuses: number[] = [];
    const credentialHeaderReads: Promise<Headers>[] = [];
    page.on('requestfinished', (request) => {
      const url = new URL(request.url());
      if (
        url.origin === stack.web &&
        (url.pathname === '/media' || url.pathname.startsWith('/media/') || url.pathname.startsWith('/_serverFn/'))
      )
        credentialHeaderReads.push(request.allHeaders().then((headers) => new Headers(headers)));
    });
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin === stack.web && url.pathname.startsWith('/media/')) mediaStatuses.push(response.status());
    });

    await page.goto(fixture.threadUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await browserExpect(page.getByRole('heading', { name: fixture.threadTitle, exact: true })).toBeVisible();
    const composer = page.locator('[data-slot="conversation-composer"]');
    const editor = composer.getByRole('textbox', { name: 'Reply', exact: true });
    const send = composer.getByRole('button', { name: 'Send', exact: true });
    const reply = 'A private image from Alice.';
    const alt = 'A tiny test image';
    await editor.fill(reply);
    const mediaId = await insertImage(page, 'private-image.png', alt);
    const postsPath = `/v1/threads/${fixture.threadId}/posts`;
    const writes = (path: string) =>
      stack
        .kernelRequests()
        .filter(({ fixtureRequest, method, url }) => !fixtureRequest && method === 'POST' && url === path);
    await send.click();
    const image = page.locator('[data-slot="post-reading-frame"]').getByRole('img', { name: alt, exact: true });
    await browserExpect(image).toBeVisible({ timeout: 30_000 });
    await stack.syncKernelRequests();
    expect(writes(postsPath).map((request) => request.responseStatus)).toEqual([201]);

    // A fresh visit must load the selected derivative, independently of the editor preview.
    const beforeReload = stack.kernelRequests().length;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await browserExpect(image).toBeVisible({ timeout: 30_000 });
    await image.scrollIntoViewIfNeeded();
    const source = await image.evaluate(async (element) => {
      if (!(element instanceof HTMLImageElement)) throw new Error('The reply has no image');
      await element.decode();
      if (!element.naturalWidth) throw new Error('The reply image has no pixels');
      return element.currentSrc;
    });
    const variant = new URL(source).pathname.split('/').at(-1)!;
    expect(variant).toMatch(/^(avif|webp)-[1-9][0-9]*$/);
    expect(source).toBe(`${stack.web}/media/${mediaId}/${variant}`);
    await stack.syncKernelRequests();
    const decisions = (since: number, slot: string) =>
      stack
        .kernelRequests()
        .slice(since)
        .filter(
          ({ fixtureRequest, method, url }) =>
            !fixtureRequest && method === 'GET' && url === `/v1/media/${mediaId}:authorizeDownload?variant=${slot}`,
        );
    const rendered = decisions(beforeReload, variant);
    expect(rendered.length).toBeGreaterThan(0);
    const selected = rendered.at(-1)!;
    expect(selected.authorizationDecision?.status).toBe(200);
    expect(jwtClaims(selected.authorization).sub).toBe(fixture.aliceAccountId);
    expect(JSON.parse(selected.authorizationDecision!.body)).toMatchObject({
      allowed: true,
      publicCache: false,
      cacheControl: 'private, no-store',
    });

    const stored = await readAttachment(stack, mediaId);
    expect(stored).toMatchObject({
      id: mediaId,
      byteCount: originalImage.byteLength,
      sha256: sha256(originalImage),
      containerId: fixture.threadId,
      uploaderId: fixture.aliceAccountId,
      state: 'available',
    });

    const postsResponse = await stack.kernel(postsPath, undefined, 'alice');
    expect(postsResponse.status).toBe(200);
    const { posts } = (await postsResponse.json()) as { posts: { id: string; body: unknown; mediaIds?: string[] }[] };
    const published = posts.filter((post) => post.mediaIds?.includes(mediaId));
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      authorId: fixture.aliceAccountId,
      threadId: fixture.threadId,
      mediaIds: [mediaId],
      visibility: 'published',
    });
    const body = parseDocument(published[0]!.body);
    expect(documentText(body)).toContain(reply);
    expect(documentPhotoAlts(body.doc, false).get(mediaId)).toBe(alt);

    const reservations = writes('/v1/media');
    const completions = writes(`/v1/media/${mediaId}:complete`);
    expect(reservations.map(({ responseStatus }) => responseStatus)).toEqual([201]);
    expect(completions.map(({ responseStatus }) => responseStatus)).toEqual([200]);
    for (const request of [...reservations, ...completions]) {
      const claims = jwtClaims(request.authorization);
      expect(claims.sub).toBe(fixture.aliceAccountId);
      expect(claims.client_id).toBe('rezics-website');
      const scopes = String(claims.scope).split(/\s+/);
      expect(scopes).toContain('media:create');
      if (request.url !== '/v1/media') expect(scopes).toContain('media:complete');
    }

    const visibleTokenState = await page.evaluate(() => ({
      cookie: document.cookie,
      local: Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
      session: Object.keys(sessionStorage).map((key) => [key, sessionStorage.getItem(key)]),
    }));
    expect(JSON.stringify(visibleTokenState)).not.toMatch(/access[_-]?token|refresh[_-]?token|eyJ[A-Za-z0-9_-]+\./i);
    const featureRequestHeaders = await Promise.race([
      Promise.all(credentialHeaderReads),
      Bun.sleep(15_000).then(() => {
        throw new Error('Browser requests for the media flow did not finish before header inspection');
      }),
    ]);
    expect(featureRequestHeaders.length).toBeGreaterThan(0);
    expect(featureRequestHeaders.some((headers) => headers.has('authorization'))).toBe(false);
    expect(mediaStatuses.length).toBeGreaterThan(0);
    expect(mediaStatuses.every((status) => status < 400)).toBe(true);

    async function download(client: APIRequestContext, accountId: string | null, slot: string, status: 200 | 404) {
      const before = stack.kernelRequests().length;
      const response = await client.get(`${stack.web}/media/${mediaId}/${slot}`);
      expect(response.status()).toBe(status);
      expect(response.headers()['cache-control']).toBe('private, no-store');
      await stack.syncKernelRequests();
      const fresh = decisions(before, slot);
      expect(fresh.length).toBe(1);
      const { authorization, authorizationDecision } = fresh[0]!;
      if (accountId === null) expect(authorization).toBeNull();
      else expect(jwtClaims(authorization).sub).toBe(accountId);
      expect(authorizationDecision?.status).toBe(status);
      const decision = JSON.parse(authorizationDecision!.body);
      if (status === 200) {
        expect(decision).toMatchObject({ allowed: true, publicCache: false, cacheControl: 'private, no-store' });
        expect(new Uint8Array(await response.body())).toEqual(new Uint8Array(originalImage));
      } else {
        expect(decision.code).toBe('not_found');
        expect(response.headers()['content-type']).toBe('application/problem+json');
        expect(await response.json()).toEqual({
          type: 'https://rezics.com/problems/not_found',
          title: 'Not Found',
          status: 404,
          code: 'not_found',
        });
      }
    }

    const aliceOriginal = (status: 200 | 404) => download(page.request, fixture.aliceAccountId, 'original', status);
    await aliceOriginal(200);
    const bob = await auth.signIn('bob', { sessionOnly: true });
    await download(bob.context.request, fixture.bobAccountId, 'original', 404);
    const anonymous = await auth.newContext('anonymous');
    await download(anonymous.request, null, 'original', 404);

    const bobCompletion = await stack.kernel(
      `/v1/media/${mediaId}:complete`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(`bob-${mediaId}`) },
        body: JSON.stringify({
          containerId: stored.containerId,
          reservationRequestId: stored.reservationRequestId,
          byteCount: originalImage.byteLength,
          sha256: sha256(originalImage),
        }),
      },
      'bob',
    );
    expect(bobCompletion.status).toBe(403);
    expect((await bobCompletion.json()).code).toBe('forbidden');

    const bobAttach = await stack.kernel(
      postsPath,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(`bob-attach-${mediaId}`) },
        body: JSON.stringify({
          body: fromPlainText("Bob cannot attach Alice's reservation."),
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
          mediaIds: [mediaId],
        }),
      },
      'bob',
    );
    expect(bobAttach.status).toBe(409);
    expect((await bobAttach.json()).code).toBe('media_unavailable');

    await page.bringToFront();
    const draft = 'This draft must not publish an erased image.';
    const erasedAlt = 'Image that will be removed';
    await editor.fill(draft);
    const unavailableId = await insertImage(page, 'unclaimable-image.png', erasedAlt);
    expect((await readAttachment(stack, unavailableId)).state).toBe('available');
    const erased = await stack.kernel(
      `/v1/media/${unavailableId}`,
      { method: 'DELETE', headers: { 'idempotency-key': JSON.stringify(`erase-${unavailableId}`) } },
      'alice',
    );
    expect(erased.status).toBe(204);

    await send.click();
    const refusal = composer.getByRole('alert').filter({ hasText: 'An image in this draft cannot be used yet.' });
    const issue = refusal.getByRole('list', { name: 'Image status' }).getByRole('listitem');
    await browserExpect(issue).toContainText(erasedAlt, { timeout: 30_000 });
    await browserExpect(issue).toContainText('This image can no longer be used.');
    await browserExpect(issue).toContainText('This image was erased.');
    await browserExpect(refusal.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await issue.getByRole('button', { name: 'Remove image', exact: true }).click();
    await browserExpect(composer.getByRole('img', { name: erasedAlt, exact: true })).toHaveCount(0);
    await browserExpect(editor).toContainText(draft);
    await stack.syncKernelRequests();
    const attempts = writes(postsPath);
    expect(attempts.map(({ responseStatus }) => responseStatus)).toEqual([201, 409]);
    expect(jwtClaims(attempts[1]!.authorization).sub).toBe(fixture.aliceAccountId);
    expect(JSON.parse(attempts[1]!.failure!.body).code).toBe('media_unavailable');
    expect((await readAttachment(stack, unavailableId)).state).toBe('erased');
    const afterFailureResponse = await stack.kernel(postsPath, undefined, 'alice');
    expect(afterFailureResponse.status).toBe(200);
    const afterFailure = (await afterFailureResponse.json()) as { posts: { id: string }[] };
    expect(afterFailure.posts.map(({ id }) => id)).toEqual(posts.map(({ id }) => id));

    async function expectRealmRead(status: 200 | 404) {
      const response = await stack.kernel(`/v1/realms/${fixture.realmId}`, undefined, 'alice');
      expect(response.status).toBe(status);
      const result = await response.json();
      if (status === 404) expect(result.code).toBe('not_found');
      else expect(result.realm).toMatchObject({ realmId: fixture.realmId, visibility: 'protected' });
    }

    await fixture.revokeAliceRealmRead();
    await expectRealmRead(404);
    await aliceOriginal(404);
    await download(page.request, fixture.aliceAccountId, variant, 404);

    await fixture.restoreAliceRealmRead();
    await expectRealmRead(200);
    await aliceOriginal(200);
    await fixture.banAlice();
    await expectRealmRead(404);
    await aliceOriginal(404);
    await download(page.request, fixture.aliceAccountId, variant, 404);
  }
});
