import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  addCitationPart,
  creationPosts,
  expectExactCreationRetry,
  loseCreationResponse,
} from './catalogue-command-response.ts';
import {
  createNativeCatalogueRelationsFixture,
  hydrate,
  readPublicStatements,
  readSlotCandidates,
  type NativeCatalogueRelationsFixture,
} from './catalogue-relations-fixture.ts';

setDefaultTimeout(900_000);
let fixture: NativeCatalogueRelationsFixture;

beforeAll(async () => {
  fixture = await createNativeCatalogueRelationsFixture();
}, 300_000);

afterAll(async () => fixture?.close(), 180_000);

async function readCreated(id: string) {
  const response = await fixture.stack.kernel(`/v1/subjects/${id}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    subject: {
      id: string;
      type: string;
      labels: Record<string, string>;
      aliases?: Record<string, string[]>;
      statements: Record<
        string,
        {
          rank?: string;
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

test('Character create reviews evidenced multilingual item, retries exact unknown delivery, and associates independently', async () => {
  const { m } = await import('../../src/paraglide/messages.js');
  const token = crypto.randomUUID();
  const label = `Evidenced character ${token}`;
  const heightUrl = 'https://example.org/character-height';
  const characterUrl = 'https://example.org/character-page';
  const pageUrl = 'https://example.org/character-source';
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const response = await page.goto(`${fixture.stack.web}/en/catalogue/character?work=${fixture.movie.id}`, {
    waitUntil: 'domcontentloaded',
  });
  expect(response?.status()).toBe(200);
  await hydrate(page);
  const form = page.getByRole('form', { name: 'Character details' });
  await form.waitFor({ state: 'visible' });

  await form.getByRole('textbox', { name: 'Name', exact: true }).fill(label);
  await form.getByRole('button', { name: 'Add a language', exact: true }).click();
  const translation = form.getByRole('group', { name: m.character_create_correction_term({ number: 2 }) });
  await translation.getByRole('textbox', { name: 'Data language' }).fill('ja');
  await translation.getByRole('textbox', { name: 'Name', exact: true }).fill('旅人');
  await translation.getByRole('textbox', { name: 'Aliases (optional)' }).fill('旅の人');

  const fact = form.getByRole('combobox', { name: 'Optional initial fact', exact: true });
  await chooseBrowserSelect(fact, 'height');
  await form.getByRole('button', { name: 'Add fact', exact: true }).click();
  const height = form.getByRole('group', { name: 'height', exact: true });
  const amount = height.getByLabel('Amount', { exact: true });
  await amount.fill('+0');
  await chooseBrowserSelect(height.getByRole('combobox', { name: 'Unit', exact: true }), 'cm');
  await chooseBrowserSelect(height.getByRole('combobox', { name: 'Rank', exact: true }), 'Preferred');
  const heightCitation = height.getByRole('group', { name: 'Citations 1', exact: true });
  await heightCitation.getByRole('textbox', { name: 'URL', exact: true }).fill(heightUrl);
  await addCitationPart(heightCitation, 'Open Library ID', 'OL27548W');
  await addCitationPart(heightCitation, 'language', 'en');

  await chooseBrowserSelect(fact, 'URL');
  await form.getByRole('button', { name: 'Add fact', exact: true }).click();
  const urlRow = form.getByRole('group', { name: 'URL', exact: true });
  await urlRow.locator('[id$="-fact"]').getByRole('textbox', { name: 'URL' }).fill(characterUrl);
  const urlCitation = urlRow.getByRole('group', { name: 'Citations 1', exact: true });
  await urlCitation.getByRole('textbox', { name: 'URL', exact: true }).fill(pageUrl);
  await addCitationPart(urlCitation, 'Open Library ID', 'OL91234W');
  await addCitationPart(urlCitation, 'language', 'ja');

  await height.getByRole('button', { name: 'Reuse this reference · Citations 1' }).click();
  const reuse = page.locator('[data-fact-reuse]');
  await reuse.getByRole('checkbox', { name: /^URL\b/ }).click();
  await reuse.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();

  await form.getByRole('button', { name: m.character_create_review(), exact: true }).click();
  const review = page.getByRole('region', { name: 'Review this character' });
  await playExpect(review).toBeVisible();
  await playExpect(review).toContainText('旅人');
  await playExpect(review).toContainText(heightUrl);
  await playExpect(review).toContainText(pageUrl);

  const errorPointer = '/statements/schema:height/0/value/content/amount';
  await fixture.stack.injectKernelFailureOnce({
    method: 'POST',
    path: '/v1/subjects',
    bodyIncludes: label,
    status: 422,
    body: JSON.stringify({ title: 'Invalid subject', status: 422, errors: [{ pointer: errorPointer }] }),
  });
  const create = form.getByRole('button', { name: m.character_create(), exact: true });
  await create.click();
  const errors = form.getByRole('region', { name: m.character_create_correction_summary(), exact: true });
  await playExpect(amount).toBeEnabled();
  await errors.getByRole('link', { name: /Amount/i }).click();
  await playExpect(amount).toBeFocused();
  await amount.fill('+171');

  await form.getByRole('button', { name: m.character_create_review(), exact: true }).click();
  await playExpect(review).toBeVisible();

  await loseCreationResponse(page, label, () => create.click());
  const retry = form.getByRole('button', { name: m.catalogue_create_retry(), exact: true });
  await playExpect(retry).toBeEnabled();

  await fixture.stack.injectCreatedSubjectReadFailureOnce({
    status: 503,
    body: '{"title":"Reader temporarily unavailable","status":503}',
  });
  await retry.click();
  const created = page.locator('[data-slot="character-created"]');
  await playExpect(created).toBeVisible();
  await playExpect(created).toContainText(/created/i);

  const characterPosts = await creationPosts(fixture.stack, label);
  expect(characterPosts[0]?.responseStatus).toBe(422);
  expect(characterPosts[1]?.idempotencyKey).not.toBe(characterPosts[0]?.idempotencyKey);
  expectExactCreationRetry(characterPosts.slice(1));
  const body = JSON.parse(characterPosts[1]!.body!) as {
    type: string;
    labels: Record<string, string>;
    aliases?: Record<string, string[]>;
    statements: Record<
      string,
      {
        rank?: string;
        value: { type: string; content: unknown };
        qualifiers: { property: { id: string }; value: { type: string; content: unknown } }[];
        references: { parts: { property: { id: string }; value: { type: string; content: unknown } }[] }[];
      }[]
    >;
  };
  expect(body.type).toBe('wd:Q95074');
  expect(body.labels).toEqual({ en: label, ja: '旅人' });
  expect(body.aliases).toEqual({ ja: ['旅の人'] });
  expect(body.statements['schema:height']?.[0]).toMatchObject({
    rank: 'preferred',
    value: { type: 'value', content: { amount: '+171', unit: 'http://www.wikidata.org/entity/Q174728' } },
    references: [
      {
        parts: [
          { property: { id: 'schema:url' }, value: { type: 'value', content: heightUrl } },
          { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL27548W' } },
          { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
        ],
      },
    ],
  });
  expect(body.statements['schema:url']?.[0]?.value).toEqual({ type: 'value', content: characterUrl });
  expect(body.statements['schema:url']?.[0]?.references).toEqual([
    {
      parts: [
        { property: { id: 'schema:url' }, value: { type: 'value', content: pageUrl } },
        { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL91234W' } },
        { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } },
      ],
    },
    {
      parts: [
        { property: { id: 'schema:url' }, value: { type: 'value', content: heightUrl } },
        { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL27548W' } },
        { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
      ],
    },
  ]);

  const failedRead = fixture.stack
    .kernelRequests()
    .findLast(
      (request) =>
        request.method === 'GET' && request.failure?.status === 503 && request.url.startsWith('/v1/subjects/'),
    );
  expect(failedRead).toBeDefined();
  const characterId = new URL(failedRead!.url, fixture.stack.kernelOrigin).pathname.slice('/v1/subjects/'.length);
  await created.locator('summary').click();
  await playExpect(created.locator('code')).toHaveText(characterId);

  await created.getByRole('button', { name: m.catalogue_retry_loading_result(), exact: true }).click();
  await playExpect(created.getByRole('link', { name: m.candidate_view_public() })).toHaveAttribute(
    'href',
    new RegExp(`^/en/subjects/${characterId}(/|$)`),
  );
  expect(await creationPosts(fixture.stack, label)).toHaveLength(3);
  const createdRead = await readCreated(characterId);
  expect(createdRead.type).toBe('wd:Q95074');
  expect(createdRead.labels.ja).toBe('旅人');
  expect(createdRead.statements['schema:height']?.[0]?.rank).toBe('preferred');
  expect(createdRead.statements['schema:height']?.[0]?.value.content).toEqual({
    amount: '+171',
    unit: 'http://www.wikidata.org/entity/Q174728',
  });
  expect(
    createdRead.statements['schema:url']?.[0]?.references.map((group) => group.parts.map((part) => part.property.id)),
  ).toEqual([
    ['schema:url', 'wdt:P648', 'schema:inLanguage'],
    ['schema:url', 'wdt:P648', 'schema:inLanguage'],
  ]);

  const associate = page.locator('[data-slot="character-associate"]');
  await playExpect(associate).toBeVisible();
  await associate.getByRole('button', { name: 'Open relation editor', exact: true }).click();
  await playExpect(associate.getByRole('combobox', { name: 'Relation', exact: true })).toHaveText('characters');
  await playExpect(associate.getByRole('combobox', { name: 'Target subject', exact: true })).toHaveValue(characterId);
  await associate.getByLabel('Citation URL', { exact: true }).fill('https://example.org/character-appearance');
  await associate.getByRole('button', { name: 'Add citation', exact: true }).click();
  await associate.getByRole('button', { name: 'Propose relation', exact: true }).click();
  const confirm = associate.getByRole('group', { name: 'Confirm: Propose relation' });
  await confirm.getByRole('button', { name: 'Propose relation', exact: true }).click();
  await playExpect(associate.getByRole('status').filter({ hasText: m.relation_proposed() })).toBeVisible();
  await playExpect(associate.getByRole('heading', { name: m.relation_review_slot(), exact: true })).toBeVisible();
  expect(await creationPosts(fixture.stack, label)).toHaveLength(3);
  expect(await readPublicStatements(fixture.stack, fixture.movie.id, 'schema:character')).toEqual([]);
  const candidates = await readSlotCandidates(fixture.stack, fixture.movie.id, {
    property: 'schema:character',
    target: characterId,
  });
  expect(candidates).toHaveLength(1);
  expect(candidates[0]?.decision).toBeNull();
  expect(candidates[0]?.statement.value).toEqual({ type: 'value', content: characterId });
  expect(candidates[0]?.statement.references[0]?.parts[0]).toMatchObject({
    property: { id: 'schema:url' },
    value: { content: 'https://example.org/character-appearance' },
  });
  await page.close();
}, 900_000);
