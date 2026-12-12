import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { documentText, type DocumentSnapshot } from '@rezics/document';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect, openBrowserSelect } from '../support/browser-select.ts';
import {
  creationPosts,
  expectExactCreationRetry,
  failNextCreationCheck,
  failNextIdentitySearch,
  loseCreationResponse,
  withCommandRoute,
} from './catalogue-command-response.ts';
import { startAuthStack } from './auth-stack.ts';
import { startNativeWebStack } from './stack.ts';

let stack: Awaited<ReturnType<typeof startNativeWebStack>>;
let auth: Awaited<ReturnType<typeof startAuthStack>>;

beforeAll(async () => {
  stack = await startNativeWebStack({ observePersonalAccess: true });
  auth = await startAuthStack(stack);
}, 300_000);

afterAll(async () => {
  await auth?.stop();
  await stack?.stop();
}, 180_000);

async function signedInPage(path = '/en/catalogue/manga') {
  const journey = await auth.signIn('alice', { returnTo: path });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(30_000);
  await page.locator('form').waitFor({ state: 'visible' });
  return { page, journey };
}

async function identity(page: Page, label: string) {
  await page.getByRole('textbox', { name: m.catalogue_create_label() }).fill(label);
  await page.getByRole('button', { name: m.identity_intake_search() }).click();
  await page.getByRole('button', { name: m.identity_intake_continue() }).click();
}

async function review(page: Page) {
  await page.getByRole('button', { name: m.manga_create_review() }).click();
  await page.locator('[data-manga-create-review]').waitFor({ state: 'visible' });
}

async function readCreated(id: string) {
  const response = await stack.kernel(`/v1/subjects/${id}`);
  expect(response.status).toBe(200);
  return (await response.json()) as {
    subject: {
      id: string;
      type: string;
      labels: Record<string, string>;
      statements: Record<
        string,
        {
          value: { type: string; content: unknown };
          qualifiers: { property: { id: string }; value: unknown }[];
          references: { parts: { value: { content: unknown } }[] }[];
        }[]
      >;
    };
  };
}

async function revokeCreate(accountId: string) {
  const response = await stack.kernel(
    '/v1/grants:revoke',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect([200, 201, 204, 409]).toContain(response.status);
}

async function grantCreate(accountId: string) {
  const response = await stack.kernel(
    '/v1/grants',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect([200, 201, 204, 409]).toContain(response.status);
}

async function expectGrains(page: Page) {
  const list = await openBrowserSelect(page.getByRole('combobox', { name: m.manga_grain() }));
  expect((await list.getByRole('option').allTextContents()).sort()).toEqual(['manga series', 'volume']);
  await page.keyboard.press('Escape');
}

test('Manga creation uses current parent authority, exact identity review and native acknowledgement recovery', async () => {
  const guest = await (await auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  await guest
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_guest() })
    .waitFor({ state: 'visible' });
  await expectGrains(guest);
  await guest.getByRole('textbox', { name: m.catalogue_create_label() }).fill('Guest manga');
  await failNextIdentitySearch(stack);
  await guest.getByRole('button', { name: m.identity_intake_search() }).click();
  await guest.getByRole('alert').filter({ hasText: m.identity_intake_unavailable() }).waitFor();
  await guest.getByRole('button', { name: m.identity_intake_unverified() }).click();
  await review(guest);
  expect(await guest.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(await creationPosts(stack, 'Guest manga')).toHaveLength(0);
  await guest.close();

  const { page, journey } = await signedInPage();
  await page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() }).waitFor();
  await failNextCreationCheck(stack);
  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_dependency() })
    .waitFor({ state: 'visible' });
  await expectGrains(page);
  await page.getByRole('button', { name: m.identity_intake_authority_retry() }).click();
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });

  const alice = await stack.authPersona('alice');
  await revokeCreate(alice.accountId);
  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_refused_permission() })
    .waitFor({ state: 'visible' });
  const refusedLabel = `Refused manga ${crypto.randomUUID()}`;
  await identity(page, refusedLabel);
  await review(page);
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  expect(await creationPosts(stack, refusedLabel)).toHaveLength(0);
  await grantCreate(alice.accountId);

  // Revoke after the page's current observation and after fresh eligibility, immediately before the native create.
  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  const staleLabel = `Revoked after review ${crypto.randomUUID()}`;
  await identity(page, staleLabel);
  await review(page);
  const submit = page.locator('#create-subject-submit');
  await withCommandRoute(
    page,
    staleLabel,
    async (route) => {
      await revokeCreate(alice.accountId);
      await route.fallback();
    },
    async () => {
      await submit.click();
      await page.getByRole('alert').filter({ hasText: m.identity_intake_authority_refused_permission() }).waitFor();
    },
  );
  const stalePosts = await creationPosts(stack, staleLabel);
  expect(stalePosts).toHaveLength(1);
  expect(stalePosts[0]?.responseStatus).toBe(403);
  expect(stalePosts[0]?.access).toMatchObject({ actorId: alice.accountId, authenticated: true, authorized: false });
  expect(await page.locator('#create-subject-submit').isDisabled()).toBe(true);
  await grantCreate(alice.accountId);

  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  const seriesLabel = `Native Manga series ${crypto.randomUUID()}`;
  const seriesText = `An independently authored account for ${seriesLabel}.`;
  await chooseBrowserSelect(page.getByRole('combobox', { name: m.authored_title() }), 'abstract');
  await page.getByRole('button', { name: m.correction_add(), exact: true, disabled: false }).click();
  await page.getByRole('textbox', { name: m.authored_language() }).fill('en');
  await page.getByRole('textbox', { name: m.authored_licence() }).fill('CC-BY-4.0');
  await page.locator('[contenteditable="true"]').last().fill(seriesText);
  await page.getByRole('checkbox', { name: m.authored_original() }).check();
  await page
    .getByRole('textbox', { name: m.relation_citation() })
    .fill('https://example.org/native-original-manga-text');
  await identity(page, seriesLabel);
  await review(page);
  const seriesReview = page.locator('[data-manga-create-review]');
  await seriesReview.getByText(seriesLabel, { exact: true }).waitFor({ state: 'visible' });
  await seriesReview.getByText(seriesText, { exact: false }).waitFor({ state: 'visible' });

  await loseCreationResponse(page, seriesLabel, () => submit.click());
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.getByText(m.manga_created(), { exact: true }).waitFor({ state: 'visible' });
  const seriesId = (await page.getByText(/^[0-9a-f-]{36}$/i).innerText()).trim();
  const openSeries = page.getByRole('link', { name: m.candidate_view_public() });
  await openSeries.waitFor({ state: 'visible' });
  expect(await openSeries.getAttribute('href')).toContain(`/subjects/${seriesId}`);
  const seriesAttempts = await creationPosts(stack, seriesLabel);
  expectExactCreationRetry(seriesAttempts);
  const series = await readCreated(seriesId);
  expect(series.subject.id).toBe(seriesId);
  expect(series.subject.type).toBe('schema:ComicSeries');
  expect(series.subject.labels.en).toBe(seriesLabel);
  const authored = series.subject.statements['schema:abstract']?.[0]?.value.content as {
    document: DocumentSnapshot;
    language: string;
    licence: string;
  };
  expect(authored.language).toBe('en');
  expect(authored.licence).toBe('CC-BY-4.0');
  expect(documentText(authored.document)).toContain(seriesText);

  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  const volumeLabel = `Native independent volume ${crypto.randomUUID()}`;
  await chooseBrowserSelect(page.getByRole('combobox', { name: m.manga_grain() }), 'volume');
  await page.getByRole('checkbox', { name: m.manga_independent() }).check();
  await chooseBrowserSelect(page.getByRole('combobox', { name: m.manga_membership() }), 'part of the series');
  await page.getByRole('button', { name: m.correction_add(), exact: true, disabled: false }).click();
  const picker = page.locator('[data-manga-picker] input[role="combobox"]').first();
  await picker.fill(seriesLabel);
  await page.getByRole('option', { name: new RegExp(seriesLabel) }).click();
  await chooseBrowserSelect(page.getByRole('combobox', { name: m.correction_add_qualifier() }), 'position');
  await page.getByRole('button', { name: m.relation_add_qualifier() }).click();
  await page.getByRole('textbox', { name: m.correction_value() }).fill('2');
  await page.getByRole('textbox', { name: m.relation_citation() }).fill('https://example.org/native-volume-membership');
  await identity(page, volumeLabel);
  await review(page);
  const volumeReview = page.locator('[data-manga-create-review]');
  await volumeReview.getByText(m.manga_independent(), { exact: false }).waitFor({ state: 'visible' });
  await stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable"}',
  });
  await submit.click();
  await page.getByText(m.manga_created(), { exact: true }).waitFor({ state: 'visible' });
  const volumeId = (await page.getByText(/^[0-9a-f-]{36}$/i).innerText()).trim();
  const retryRead = page.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true });
  await page.getByText(m.catalogue_create_reader_unavailable()).waitFor();
  await retryRead.click();
  const openVolume = page.getByRole('link', { name: m.candidate_view_public() });
  await openVolume.waitFor({ state: 'visible' });
  expect(await openVolume.getAttribute('href')).toContain(`/subjects/${volumeId}`);
  expect(await creationPosts(stack, volumeLabel)).toHaveLength(1);
  const volume = await readCreated(volumeId);
  expect(volume.subject.type).toBe('schema:PublicationVolume');
  expect(volume.subject.labels.en).toBe(volumeLabel);
  expect(volume.subject.statements['wdt:P179']?.[0]).toMatchObject({
    value: { content: seriesId },
    qualifiers: [{ property: { id: 'schema:position' }, value: { content: '2' } }],
    references: [{ parts: [{ value: { content: 'https://example.org/native-volume-membership' } }] }],
  });

  // A completed native ACK cannot repaint a route after its original creator has deliberately left.
  await page.goto(`${stack.web}/en/catalogue/manga`, { waitUntil: 'domcontentloaded' });
  const retiredLabel = `Retired Manga creator ${crypto.randomUUID()}`;
  await identity(page, retiredLabel);
  await review(page);
  const release = Promise.withResolvers<void>();
  let captured = false;
  await withCommandRoute(
    page,
    retiredLabel,
    async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      try {
        expect(response.status()).toBe(200);
        const body = await response.body();
        captured = true;
        await release.promise;
        await route.fulfill({ response, body });
      } finally {
        await response.dispose();
      }
    },
    async () => {
      try {
        await submit.click();
        await playExpect.poll(() => captured, { timeout: 30_000 }).toBe(true);
        await page.getByRole('link', { name: m.catalogue_create_search() }).click();
        const dialog = page.getByRole('alertdialog');
        await dialog.getByRole('button', { name: m.thread_authoring_leave(), exact: true }).click();
        await page.waitForURL((url) => url.pathname.startsWith('/en/search'));
      } finally {
        release.resolve();
      }
    },
  );
  const retired = await creationPosts(stack, retiredLabel);
  expect(retired.map((request) => request.responseStatus)).toEqual([201]);
  expect(await page.getByText(m.manga_created(), { exact: true }).count()).toBe(0);
  await journey.context.close();
}, 900_000);
