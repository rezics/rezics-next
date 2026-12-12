import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { expect as playExpect } from 'playwright/test';
import {
  createNativeCatalogueRelationsFixture,
  type NativeCatalogueRelationsFixture,
} from './catalogue-relations-fixture.ts';

setDefaultTimeout(900_000);
let fixture: NativeCatalogueRelationsFixture;

beforeAll(async () => {
  fixture = await createNativeCatalogueRelationsFixture();
}, 300_000);

afterAll(async () => fixture?.close(), 180_000);

async function open(page: Page, route: string) {
  const response = await page.goto(`${fixture.stack.web}${route}`, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  await page.locator('#create-type').waitFor({ state: 'visible' });
}

function posts(label: string) {
  return fixture.stack.kernelRequests().filter((request) => {
    if (request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body) return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
}

async function addPart(group: Locator, label: string, value: string) {
  await chooseBrowserSelect(group.getByLabel(m.correction_add_part(), { exact: true }), label);
  await group.getByRole('button', { name: m.correction_add(), exact: true }).click();
  await group.locator('div[data-statement-addition]').filter({ hasText: label }).getByRole('textbox').fill(value);
}

async function reviewAndCreate(page: Page, review: Locator) {
  const submit = page.locator('#create-subject-submit');
  await submit.click();
  await playExpect(review).toBeVisible();
  await submit.click();
}

async function readCreated(id: string) {
  const response = await fixture.stack.kernel(`/v1/subjects/${id}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    subject: {
      id: string;
      type: string;
      statements: Record<
        string,
        {
          value: { type: string; content: unknown };
          qualifiers: { property: { id: string }; value: { type: string; content: unknown } }[];
          references: { parts: { property: { id: string }; value: { type: string; content: unknown } }[] }[];
        }[]
      >;
    };
  };
  expect(body.subject.id).toBe(id);
  return body.subject;
}

test('Literary and Screen creation retain grouped evidence, addressed repair, and exact unknown retry', async () => {
  const token = crypto.randomUUID();
  const literaryLabel = `Structured literary work ${token}`;
  const literaryUrl = 'https://example.org/literary-source';
  const literaryPage = await fixture.alice.context.newPage();
  literaryPage.setDefaultTimeout(60_000);
  await open(literaryPage, '/en/catalogue/literary');
  await chooseBrowserSelect(literaryPage.locator('#create-type'), 'book');
  await literaryPage.locator('#create-language-0').fill('en');
  await literaryPage.locator('#create-label-0').fill(literaryLabel);
  await chooseBrowserSelect(literaryPage.getByLabel(m.refinement_property(), { exact: true }), 'word count');
  await literaryPage.getByRole('button', { name: m.correction_add(), exact: true }).click();
  const literaryRow = literaryPage.getByRole('region', { name: 'word count', exact: true });
  await literaryRow.getByLabel(m.correction_amount(), { exact: true }).fill('+0');
  await chooseBrowserSelect(literaryRow.getByLabel(m.correction_unit(), { exact: true }), m.correction_unitless());
  const literaryReference = literaryRow.getByRole('group', { name: 'Citations 1', exact: true });
  await literaryReference.getByRole('textbox').fill(literaryUrl);
  await addPart(literaryReference, 'Open Library ID', 'OL27548W');
  await addPart(literaryReference, 'language', 'en');
  await reviewAndCreate(literaryPage, literaryPage.locator('[data-literary-create-review]'));
  await literaryPage.waitForURL((url) => /^\/en\/subjects\/[0-9a-f-]+\//i.test(url.pathname));
  const literaryId = new URL(literaryPage.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(literaryId).toBeTruthy();
  await fixture.stack.syncKernelRequests();
  const literaryPosts = posts(literaryLabel);
  expect(literaryPosts).toHaveLength(1);
  expect(literaryPosts[0]?.responseStatus).toBe(201);
  const literaryBody = JSON.parse(literaryPosts[0]!.body!) as {
    statements: Record<string, { value: { content: unknown }; references: { parts: unknown[] }[] }[]>;
  };
  expect(literaryBody.statements['schema:wordCount']?.[0]?.value.content).toEqual({ amount: '+0', unit: '1' });
  expect(literaryBody.statements['schema:wordCount']?.[0]?.references).toHaveLength(1);
  expect(literaryBody.statements['schema:wordCount']?.[0]?.references[0]?.parts).toEqual([
    { property: { id: 'schema:url' }, value: { type: 'value', content: literaryUrl } },
    { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL27548W' } },
    { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
  ]);
  const literaryRead = await readCreated(literaryId!);
  expect(literaryRead.type).toBe('schema:Book');
  expect(
    literaryRead.statements['schema:wordCount']?.[0]?.references[0]?.parts.map((part) => part.property.id),
  ).toEqual(['schema:url', 'wdt:P648', 'schema:inLanguage']);

  const screenLabel = `Structured screen work ${token}`;
  const screenPage = await fixture.alice.context.newPage();
  screenPage.setDefaultTimeout(60_000);
  await open(screenPage, '/en/catalogue/screen');
  await chooseBrowserSelect(screenPage.locator('#create-type'), 'film');
  await screenPage.locator('#create-language-0').fill('en');
  await screenPage.locator('#create-label-0').fill(screenLabel);
  await chooseBrowserSelect(screenPage.getByLabel(m.character_add_fact(), { exact: true }), 'director');
  await screenPage.getByRole('button', { name: m.correction_add(), exact: true }).click();
  const director = screenPage.getByRole('combobox', { name: /director/i });
  await director.fill(fixture.person.label);
  await playExpect(screenPage.getByRole('option', { name: fixture.person.label })).toBeVisible({ timeout: 30_000 });
  await screenPage.getByRole('option', { name: fixture.person.label }).click();
  const qualifiers = screenPage.locator('section[id$="-qualifiers"]');
  await chooseBrowserSelect(qualifiers.getByLabel(m.correction_add_qualifier(), { exact: true }), 'position');
  await qualifiers.getByRole('button', { name: m.correction_add(), exact: true }).click();
  await qualifiers.getByRole('textbox').fill('1');
  const screenReferences = screenPage.locator('section[id$="-references"]');
  const firstReference = screenReferences.getByRole('group', { name: 'Citations 1', exact: true });
  await firstReference.getByRole('textbox').fill('https://example.org/removed-source');
  const addReference = screenReferences.getByRole('button', { name: m.correction_add_reference(), exact: true });
  await addReference.click();
  await addReference.click();
  const lastReference = screenReferences.getByRole('group', { name: 'Citations 3', exact: true });
  const secondUrl = 'https://example.org/screen-source';
  await addPart(lastReference, 'URL', secondUrl);
  await addPart(lastReference, 'Open Library ID', 'OL27548W');
  await addPart(lastReference, 'language', 'en');

  // The blank middle citation is omitted from the submitted statement.
  const errorPointer = '/statements/schema:director/0/references/1/parts/1/value/content';
  await fixture.stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/subjects',
    status: 422,
    body: JSON.stringify({ title: 'Invalid subject', status: 422, errors: [{ pointer: errorPointer }] }),
  });
  const review = screenPage.locator('[data-screen-create-review]');
  await reviewAndCreate(screenPage, review);
  const repair = screenPage.getByRole('alert').getByRole('link', { name: /Open Library ID/i });
  await playExpect(repair).toBeVisible();
  const targetId = decodeURIComponent((await repair.getAttribute('href'))!.slice(1));
  const remove = m.correction_remove_reference();
  await firstReference.getByRole('button', { name: remove, exact: true }).click();
  const confirm = firstReference.getByRole('group', { name: m.candidate_confirm_title({ action: remove }) });
  await confirm.getByRole('button', { name: m.contribution_confirm(), exact: true }).click();
  await repair.click();
  const repaired = screenReferences
    .locator('div[data-statement-addition]')
    .filter({ hasText: 'Open Library ID' })
    .getByRole('textbox');
  await playExpect(repaired).toHaveValue('OL27548W');
  await playExpect(repaired).toHaveId(targetId);
  await playExpect(repaired).toBeFocused();
  await repaired.fill('OL91234W');

  let droppedStatus: number | undefined;
  const dropFirstCreateResponse = async (route: import('playwright').Route) => {
    if (!droppedStatus && route.request().method() === 'POST' && route.request().postData()?.includes(token)) {
      const response = await route.fetch();
      droppedStatus = response.status();
      await route.abort('failed');
      return;
    }
    await route.continue();
  };
  await screenPage.route('**/_serverFn/**', dropFirstCreateResponse);
  await reviewAndCreate(screenPage, review);
  await screenPage.getByRole('alert').filter({ hasText: m.catalogue_create_uncertain() }).waitFor();
  await screenPage.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await screenPage.waitForURL((url) => /^\/en\/subjects\/[0-9a-f-]+\//i.test(url.pathname));
  await screenPage.unroute('**/_serverFn/**', dropFirstCreateResponse);

  expect(droppedStatus).toBe(200);
  await fixture.stack.syncKernelRequests();
  const screenPosts = posts(screenLabel);
  expect(screenPosts).toHaveLength(3);
  expect(screenPosts[0]?.responseStatus).toBe(422);
  const rejected = JSON.parse(screenPosts[0]!.body!).statements['schema:director'][0];
  expect(rejected.references).toHaveLength(2);
  expect(rejected.references[1].parts[1].value.content).toBe('OL27548W');
  expect(screenPosts[1]?.responseStatus).toBe(201);
  expect(screenPosts[1]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(screenPosts[2]?.idempotencyKey).toBe(screenPosts[1]?.idempotencyKey);
  expect(screenPosts[2]?.body).toBe(screenPosts[1]?.body);
  const screenBody = JSON.parse(screenPosts[1]!.body!) as {
    statements: Record<
      string,
      {
        value: { content: string };
        qualifiers: { property: { id: string }; value: { content: string } }[];
        references: { parts: { property: { id: string }; value: { content: unknown } }[] }[];
      }[]
    >;
  };
  expect(screenBody.statements['schema:director']?.[0]?.value.content).toBe(fixture.person.id);
  expect(screenBody.statements['schema:director']?.[0]?.qualifiers).toEqual([
    { property: { id: 'schema:position' }, value: { type: 'value', content: '1' } },
  ]);
  expect(screenBody.statements['schema:director']?.[0]?.references).toEqual([
    {
      parts: [
        { property: { id: 'schema:url' }, value: { type: 'value', content: secondUrl } },
        { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL91234W' } },
        { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
      ],
    },
  ]);
  const screenId = new URL(screenPage.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  expect(screenId).toBeTruthy();
  const screenRead = await readCreated(screenId!);
  expect(screenRead.type).toBe('schema:Movie');
  expect(screenRead.statements['schema:director']?.[0]?.value.content).toBe(fixture.person.id);
  expect(screenRead.statements['schema:director']?.[0]?.qualifiers[0]?.value.content).toBe('1');
  expect(screenRead.statements['schema:director']?.[0]?.references[0]?.parts.map((part) => part.property.id)).toEqual([
    'schema:url',
    'wdt:P648',
    'schema:inLanguage',
  ]);
}, 900_000);
