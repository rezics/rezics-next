import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { subjectHref } from '../../src/subject/subject-href.ts';
import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect, openBrowserSelect } from '../support/browser-select.ts';
import { hydrate, readPublicStatements, readSlotCandidates, waitForSuggestion } from './catalogue-relations-fixture.ts';
import { startCatalogueStoryArcFixture, type NativeStoryArcFixture } from './catalogue-story-arc-fixture.ts';
import type { NativeKernelRequest } from './stack.ts';

setDefaultTimeout(900_000);

const storyArcType = 'wd:Q2620972';
const storyArcProperty = 'rezics:storyArc';
const citation = 'https://example.org/native-story-arc-range';
let fixture: NativeStoryArcFixture;

beforeAll(async () => {
  fixture = await startCatalogueStoryArcFixture();
}, 300_000);

afterAll(async () => fixture?.close(), 180_000);

type CreatedInput = {
  type?: string;
  labels?: Record<string, string>;
  statements?: unknown;
  source?: unknown;
  sourceRecords?: unknown;
};

type RelationProposal = {
  statement?: {
    value?: { content?: unknown };
    qualifiers?: { property?: { id?: string }; value?: { content?: unknown } }[];
    references?: { parts?: { property?: { id?: string }; value?: { content?: unknown } }[] }[];
  };
  source?: unknown;
  sourceRecords?: unknown;
};

function subjectPosts(label: string): NativeKernelRequest[] {
  return fixture.stack.kernelRequests().filter((request) => {
    if (request.fixtureRequest || request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body)
      return false;
    return (JSON.parse(request.body) as CreatedInput).labels?.en === label;
  });
}

function candidatePosts(id: string): NativeKernelRequest[] {
  return fixture.stack
    .kernelRequests()
    .filter(
      (request) =>
        !request.fixtureRequest && request.method === 'POST' && request.url === `/v1/subjects/${id}/candidates`,
    );
}

async function confirmNamed(page: Page, action: string): Promise<void> {
  const group = page.getByRole('group', { name: `Confirm: ${action}` });
  if (!(await group.isVisible())) {
    await page.getByRole('button', { name: action, exact: true }).last().click();
    await playExpect(group).toBeVisible();
  }
  await group.getByRole('button', { name: action, exact: true }).click();
}

async function addQualifier(work: Locator, label: string, value: string) {
  await chooseBrowserSelect(work.getByRole('combobox', { name: 'Qualifier', exact: true }), label);
  await work.getByRole('button', { name: 'Add a qualifier', exact: true }).click();
  await work.getByRole('textbox', { name: label, exact: true }).fill(value);
}

test('creating a story arc keeps parent linking, read recovery, and selection as separate native actions', async () => {
  const marker = crypto.randomUUID().slice(0, 8);
  const arcLabel = `Native narrative arc ${marker}`;
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const createPath = `/en/catalogue/story-arc?work=${fixture.parent.id}`;
  const opened = await page.goto(`${fixture.stack.web}${createPath}`, { waitUntil: 'domcontentloaded' });
  expect(opened?.status()).toBe(200);
  await hydrate(page);
  expect(await page.locator('html').getAttribute('lang')).toBe('en');
  expect(new URL(page.url()).pathname).toBe('/en/catalogue/story-arc');
  await playExpect(page.getByRole('heading', { name: fixture.parent.label })).toBeVisible();
  await playExpect(page.getByRole('status').filter({ hasText: m.identity_intake_authority_allowed() })).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(arcLabel);
  await fixture.stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Temporarily unavailable"}',
  });
  const create = page.getByRole('button', { name: 'Create subject', exact: true });
  await create.click();
  await playExpect(page.getByRole('region', { name: 'Review this story arc' })).toBeVisible();
  await create.click();
  await playExpect(page.getByRole('status').filter({ hasText: 'Subject created.' })).toBeVisible();
  await playExpect(page.getByText(m.catalogue_create_reader_unavailable())).toBeVisible();

  await fixture.stack.syncKernelRequests();
  const created = subjectPosts(arcLabel);
  expect(created).toHaveLength(1);
  expect(created[0]?.responseStatus).toBe(201);
  expect(created[0]?.authorization?.startsWith('Bearer ')).toBe(true);
  const body = JSON.parse(created[0]!.body!) as CreatedInput;
  expect(body.type).toBe(storyArcType);
  expect(body.labels).toEqual({ en: arcLabel });
  expect(body).not.toHaveProperty('statements');
  expect(body).not.toHaveProperty('source');
  expect(body).not.toHaveProperty('sourceRecords');
  const failedRead = fixture.stack
    .kernelRequests()
    .find(
      (request) =>
        request.method === 'GET' && request.url.startsWith('/v1/subjects/') && request.failure?.status === 503,
    );
  expect(failedRead).toBeDefined();
  const arcId = failedRead!.url.slice('/v1/subjects/'.length);
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);
  const arc = await fixture.stack.kernel(`/v1/subjects/${arcId}`);
  expect(arc.status).toBe(200);
  const arcRead = (await arc.json()) as { subject: { id: string; type: string; statements?: Record<string, unknown> } };
  expect(arcRead.subject).toMatchObject({ id: arcId, type: storyArcType });
  expect(arcRead.subject.statements?.[storyArcProperty]).toBeUndefined();

  await page.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await playExpect(page.getByRole('link', { name: 'Connect and correct this arc' })).toBeVisible();
  await waitForSuggestion(fixture.stack, { id: arcId, type: storyArcType, label: arcLabel });
  const editor = subjectHref({ id: arcId, label: arcLabel }, 'en');
  const editorOpened = await page.goto(`${fixture.stack.web}${editor.href}/story-arc?work=${fixture.parent.id}`, {
    waitUntil: 'domcontentloaded',
  });
  expect(editorOpened?.status()).toBe(200);
  await hydrate(page);
  expect(new URL(page.url()).pathname).toBe(`${editor.href}/story-arc`);
  await playExpect(
    page.getByRole('region', { name: 'Arc identity' }).getByText(arcLabel, { exact: true }),
  ).toBeVisible();
  const work = page.getByRole('region', { name: 'Work and arc order' });
  await work.getByRole('button', { name: 'Open relation editor', exact: true }).click();
  const relation = work.getByRole('combobox', { name: 'Relation', exact: true });
  const list = await openBrowserSelect(relation);
  const offered = await list.getByRole('option').allTextContents();
  expect(offered.filter((label) => label !== m.candidate_choose_field())).toEqual(['Story arcs']);
  await list.getByRole('option', { name: 'Story arcs', exact: true }).click();
  const target = work.getByRole('combobox', { name: 'Target subject', exact: true });
  await target.fill(arcLabel);
  await playExpect(page.getByRole('option', { name: arcLabel })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('option', { name: arcLabel }).click();
  await addQualifier(work, 'position', '1');
  await addQualifier(work, 'First part', '1');
  await addQualifier(work, 'Last part', '8');
  await work.getByLabel('Citation URL', { exact: true }).fill(citation);
  await work.getByRole('button', { name: 'Add citation', exact: true }).click();
  await confirmNamed(page, 'Propose relation');
  await playExpect(page.getByRole('status').filter({ hasText: 'Relation proposed.' })).toBeVisible();
  await fixture.stack.syncKernelRequests();
  const proposal = candidatePosts(fixture.parent.id).at(-1);
  expect(proposal?.responseStatus).toBe(201);
  const proposed = JSON.parse(proposal!.body!) as RelationProposal;
  expect(proposed.statement?.value?.content).toBe(arcId);
  expect(proposed.statement?.qualifiers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        property: expect.objectContaining({ id: 'schema:position' }),
        value: { content: '1' },
      }),
      expect.objectContaining({
        property: expect.objectContaining({ id: 'rezics:firstPart' }),
        value: { content: '1' },
      }),
      expect.objectContaining({
        property: expect.objectContaining({ id: 'rezics:lastPart' }),
        value: { content: '8' },
      }),
    ]),
  );
  expect(proposed.statement?.references?.[0]?.parts).toContainEqual(
    expect.objectContaining({
      property: expect.objectContaining({ id: 'schema:url' }),
      value: expect.objectContaining({ content: citation }),
    }),
  );
  expect(proposed).not.toHaveProperty('source');
  expect(proposed).not.toHaveProperty('sourceRecords');
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);
  const slot = { property: storyArcProperty, target: arcId };
  const pending = await readSlotCandidates(fixture.stack, fixture.parent.id, slot);
  expect(pending).toHaveLength(1);

  await confirmNamed(page, 'Accept suggestion');
  await playExpect(page.getByRole('status').filter({ hasText: 'Suggestion accepted' })).toBeVisible();
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);

  await confirmNamed(page, 'Select for public subject');
  await playExpect(
    page.getByRole('status').filter({ hasText: 'This suggestion is selected in the current public subject.' }),
  ).toBeVisible();
  const selected = await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty);
  expect(selected).toHaveLength(1);
  expect(selected[0]).toMatchObject({
    id: pending[0]!.id,
    value: { content: arcId },
  });
  expect(selected[0]?.qualifiers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ property: expect.objectContaining({ id: 'schema:position' }) }),
      expect.objectContaining({ property: expect.objectContaining({ id: 'rezics:firstPart' }) }),
      expect.objectContaining({ property: expect.objectContaining({ id: 'rezics:lastPart' }) }),
    ]),
  );
  const stillArc = await fixture.stack.kernel(`/v1/subjects/${arcId}`);
  expect(stillArc.status).toBe(200);
  expect(((await stillArc.json()) as { subject: { type: string } }).subject.type).toBe(storyArcType);
  await page.close();
});

test('a Realm address stays unavailable, and a volume, season or release is not an arc', async () => {
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const realm = crypto.randomUUID();
  await fixture.stack.syncKernelRequests();
  const start = fixture.stack.kernelRequests().length;
  const realmOpened = await page.goto(`${fixture.stack.web}/en/catalogue/story-arc?realm=${realm}`, {
    waitUntil: 'domcontentloaded',
  });
  expect(realmOpened?.status()).toBe(200);
  await hydrate(page);
  await playExpect(page.getByRole('status').filter({ hasText: m.story_arc_context_unsupported() })).toBeVisible();
  await playExpect(page.getByRole('link', { name: m.story_arc_choose_global() })).toHaveAttribute(
    'href',
    '/en/catalogue/story-arc',
  );
  expect(await page.getByRole('button', { name: 'Create subject', exact: true }).count()).toBe(0);

  for (const subject of [fixture.volume, fixture.season, fixture.release]) {
    const href = `${subjectHref(subject, 'en').href}/story-arc`;
    const opened = await page.goto(`${fixture.stack.web}${href}`, { waitUntil: 'domcontentloaded' });
    expect(opened?.status()).toBe(200);
    await hydrate(page);
    await playExpect(page.getByRole('alert').filter({ hasText: 'Check the value and citations.' })).toBeVisible();
    expect(await page.getByRole('button', { name: 'Create subject', exact: true }).count()).toBe(0);
    expect(await page.getByRole('heading', { name: subject.label, exact: true }).count()).toBe(0);
  }
  await fixture.stack.syncKernelRequests();
  expect(
    fixture.stack
      .kernelRequests()
      .slice(start)
      .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === '/v1/subjects'),
  ).toEqual([]);
  await page.close();
});

test('guest, unsigned grant, and unavailable observation keep work readable and do not create', async () => {
  const createPath = `/en/catalogue/story-arc?work=${fixture.parent.id}`;
  const guest = await (await fixture.auth.context('anonymous')).newPage();
  guest.setDefaultTimeout(30_000);
  await guest.goto(`${fixture.stack.web}${createPath}`, { waitUntil: 'domcontentloaded' });
  await hydrate(guest);
  await playExpect(guest.getByRole('heading', { name: fixture.parent.label })).toBeVisible();
  await guest
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_guest() })
    .waitFor({ state: 'visible' });
  expect(await guest.getByRole('textbox', { name: 'Name', exact: true }).count()).toBeGreaterThan(0);
  expect(await guest.getByRole('button', { name: 'Create subject', exact: true }).isDisabled()).toBe(true);
  await guest.close();

  const bob = await fixture.auth.signIn('bob', { returnTo: createPath });
  const bobPage = bob.context.pages().at(-1)!;
  bobPage.setDefaultTimeout(30_000);
  await hydrate(bobPage);
  await playExpect(bobPage.getByRole('heading', { name: fixture.parent.label })).toBeVisible();
  await bobPage
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_refused_permission() })
    .waitFor({ state: 'visible' });
  const bobLabel = `Unsigned story arc ${crypto.randomUUID()}`;
  await bobPage.getByRole('textbox', { name: 'Name', exact: true }).fill(bobLabel);
  expect(await bobPage.getByRole('button', { name: 'Create subject', exact: true }).isDisabled()).toBe(true);
  await fixture.stack.syncKernelRequests();
  expect(subjectPosts(bobLabel)).toHaveLength(0);
  await bobPage.close();

  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  await fixture.stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/viewerActions',
    status: 503,
    body: '{"title":"Temporarily unavailable","status":503,"code":"dependency_unavailable"}',
  });
  await page.goto(`${fixture.stack.web}${createPath}`, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await playExpect(page.getByRole('heading', { name: fixture.parent.label })).toBeVisible();
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_dependency() })
    .waitFor({ state: 'visible' });
  expect(await page.getByRole('textbox', { name: 'Name', exact: true }).count()).toBeGreaterThan(0);
  expect(await page.getByRole('button', { name: 'Create subject', exact: true }).isDisabled()).toBe(true);
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await page.close();
}, 300_000);

test('revoked Story Arc eligibility refuses a stale review, then exact-key recovery retries only the known read', async () => {
  const marker = crypto.randomUUID().slice(0, 8);
  const arcLabel = `Native eligibility arc ${marker}`;
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const createPath = `/en/catalogue/story-arc?work=${fixture.parent.id}`;
  await page.goto(`${fixture.stack.web}${createPath}`, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(arcLabel);
  const create = page.getByRole('button', { name: 'Create subject', exact: true });
  await create.click();
  await playExpect(page.getByRole('region', { name: 'Review this story arc' })).toBeVisible();

  const alice = await fixture.stack.authPersona('alice');
  const revoked = await fixture.stack.kernel(
    '/v1/grants:revoke',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: alice.accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect([200, 201, 204, 409]).toContain(revoked.status);
  await create.click();
  await page
    .getByRole('alert')
    .filter({ hasText: m.identity_intake_authority_refused_permission() })
    .waitFor({ state: 'visible' });
  await fixture.stack.syncKernelRequests();
  expect(subjectPosts(arcLabel)).toHaveLength(0);

  const restored = await fixture.stack.kernel(
    '/v1/grants',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: alice.accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect([200, 201, 204, 409]).toContain(restored.status);
  await page.getByRole('button', { name: m.identity_intake_authority_retry(), exact: true }).click();
  await page
    .getByRole('status')
    .filter({ hasText: m.identity_intake_authority_allowed() })
    .waitFor({ state: 'visible' });

  let droppedResponse: { status: number; body: string } | undefined;
  const dropFirstCreateResponse = async (route: import('playwright').Route) => {
    if (!droppedResponse && route.request().method() === 'POST') {
      const response = await route.fetch();
      droppedResponse = { status: response.status(), body: await response.text() };
      await route.abort('failed');
      return;
    }
    await route.continue();
  };
  await page.route('**/_serverFn/**', dropFirstCreateResponse);
  await create.click();
  await page.getByRole('alert').waitFor({ state: 'visible' });
  await fixture.stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable"}',
  });
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await page.unroute('**/_serverFn/**', dropFirstCreateResponse);
  await playExpect(page.getByRole('status').filter({ hasText: 'Subject created.' })).toBeVisible();
  const createdId = (await page.locator('code').innerText()).trim();
  expect(createdId).toMatch(/^[0-9a-f-]{36}$/i);
  await fixture.stack.syncKernelRequests();
  const created = subjectPosts(arcLabel);
  expect(created.length).toBeGreaterThanOrEqual(1);
  expect(created.every((request) => request.idempotencyKey === created[0]?.idempotencyKey)).toBe(true);
  expect(created.every((request) => request.body === created[0]?.body)).toBe(true);
  await page.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await playExpect(page.getByRole('link', { name: 'Connect and correct this arc' })).toBeVisible();
  await fixture.stack.syncKernelRequests();
  expect(subjectPosts(arcLabel).length).toBe(created.length);
  const native = await fixture.stack.kernel(`/v1/subjects/${createdId}`);
  expect(native.status).toBe(200);
  expect(((await native.json()) as { subject: { id: string; type: string } }).subject).toMatchObject({
    id: createdId,
    type: storyArcType,
  });
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);
  await page.close();
}, 300_000);
