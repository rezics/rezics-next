import { expect } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import { expect as playExpect } from 'playwright/test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import {
  addCitationPart,
  creationPosts,
  expectExactCreationRetry,
  loseCreationResponse,
} from './catalogue-creation-fixture.ts';
import { catalogueFixtureSuite } from './catalogue-creation-suite.ts';
import { hydrate, readPublicStatements } from './catalogue-relations-fixture.ts';
import { startCatalogueStoryArcFixture } from './catalogue-story-arc-fixture.ts';

const storyArcType = 'wd:Q2620972';
const storyArcProperty = 'rezics:storyArc';
const suite = catalogueFixtureSuite('story-arc-initial-evidence', startCatalogueStoryArcFixture);

suite.test('creates cited StoryArc evidence, repairs a native nested diagnostic, and resolves unknown delivery exactly', async (fixture) => {
  const token = crypto.randomUUID().slice(0, 8);
  const label = `Native evidenced story arc ${token}`;
  const alternate = `旅の編 ${token}`;
  const statementUrl = 'https://';
  const correctedUrl = `https://example.org/story-arc/${token}`;
  const externalUrl = `https://example.net/story-arc/${token}`;
  const citation = `https://source.example/story-arc/${token}`;
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const opened = await page.goto(`${fixture.stack.web}/en/catalogue/story-arc?work=${fixture.parent.id}`, {
    waitUntil: 'domcontentloaded',
  });
  expect(opened?.status()).toBe(200);
  await hydrate(page);
  const form = page.locator('form').filter({ has: page.getByLabel('Initial fact property', { exact: true }) });
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(label);
  await page.getByRole('button', { name: 'Add a language', exact: true }).click();
  await page.getByRole('textbox', { name: 'Data language' }).nth(1).fill('ja');
  await page.getByRole('textbox', { name: 'Name', exact: true }).nth(1).fill(alternate);
  await page.getByRole('textbox', { name: 'Aliases (optional)' }).nth(1).fill(`別名 ${token}`);

  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Initial fact property', exact: true }), 'URL');
  await page.getByRole('button', { name: 'Add URL', exact: true }).click();
  const urlRow = form.getByRole('group', { name: 'URL', exact: true });
  const url = urlRow.locator('[id$="-fact"]').getByRole('textbox', { name: 'URL', exact: true });
  await url.fill(statementUrl);
  const urlCitation = urlRow.locator('section[id$="-references"]').getByRole('group', { name: /Citations 1/ });
  await urlCitation.getByLabel('URL', { exact: true }).fill(citation);
  await addCitationPart(urlCitation, 'Open Library ID', `OL${token}W`);
  await addCitationPart(urlCitation, 'language', 'en');

  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Initial fact property', exact: true }), 'exact match');
  await page.getByRole('button', { name: 'Add exact match', exact: true }).click();
  const sameAsRow = form.getByRole('group', { name: 'exact match', exact: true });
  await sameAsRow.locator('[id$="-fact"]').getByRole('textbox', { name: 'URL', exact: true }).fill(externalUrl);
  await urlRow.getByRole('button', { name: /Reuse this reference/ }).click();
  const reuse = page.locator('[data-fact-reuse]');
  await reuse.getByRole('checkbox').check();
  await reuse.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();

  const submit = page.getByRole('button', { name: m.catalogue_create_submit(), exact: true });
  await page.getByRole('button', { name: m.rw_catalogue_review(), exact: true }).click();
  const review = page.getByRole('region', { name: m.story_arc_create_review_title() });
  await playExpect(review).toBeVisible();
  await playExpect(review).toContainText(alternate);
  await playExpect(review).toContainText(citation);
  await playExpect(review).toContainText(`OL${token}W`);
  await submit.click();

  const repair = page.getByRole('link', { name: /Value/ });
  await playExpect(repair).toBeVisible();
  const targetId = decodeURIComponent((await repair.getAttribute('href'))!.slice(1));
  await repair.click();
  await playExpect(url).toHaveAttribute('id', targetId);
  await playExpect(url).toBeFocused();
  await url.fill(correctedUrl);

  await page.getByRole('button', { name: m.rw_catalogue_review(), exact: true }).click();
  await playExpect(review).toBeVisible();
  await loseCreationResponse(page, label, () => submit.click());
  await page.getByRole('button', { name: m.catalogue_create_retry(), exact: true }).click();
  await playExpect(page.getByRole('status').filter({ hasText: m.catalogue_create_created() })).toBeVisible();

  const posts = await creationPosts(fixture.stack, label);
  expect(posts[0]?.responseStatus).toBe(422);
  expect(posts[1]?.idempotencyKey).not.toBe(posts[0]?.idempotencyKey);
  expectExactCreationRetry(posts.slice(1));
  const item = JSON.parse(posts[1]!.body!) as {
    type: string;
    labels: Record<string, string>;
    aliases: Record<string, string[]>;
    statements: Record<
      string,
      {
        rank?: string;
        value: { type: string; content: unknown };
        qualifiers: unknown[];
        references: { parts: { property: { id: string }; value: { type: string; content: unknown } }[] }[];
      }[]
    >;
  };
  expect(item.type).toBe(storyArcType);
  expect(item.labels).toMatchObject({ en: label, ja: alternate });
  expect(item.aliases.ja).toEqual([`別名 ${token}`]);
  expect(item.statements['schema:url']?.[0]).toMatchObject({
    rank: 'normal',
    value: { type: 'value', content: correctedUrl },
    qualifiers: [],
    references: [
      {
        parts: [
          { property: { id: 'schema:url' }, value: { type: 'value', content: citation } },
          { property: { id: 'wdt:P648' }, value: { type: 'value', content: `OL${token}W` } },
          { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
        ],
      },
    ],
  });
  expect(item.statements['schema:sameAs']?.[0]?.references).toEqual(item.statements['schema:url']?.[0]?.references);

  const continuation = page.getByRole('link', { name: 'Connect and correct this arc', exact: true });
  const href = await continuation.getAttribute('href');
  expect(href).toContain(`/story-arc?work=${fixture.parent.id}`);
  const createdId = href!.match(/\/subjects\/([^/]+)/)?.[1];
  expect(createdId).toBeTruthy();
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);
  const nativeRead = await fixture.stack.kernel(`/v1/subjects/${createdId}`);
  expect(nativeRead.status).toBe(200);
  expect(await readPublicStatements(fixture.stack, createdId!, 'schema:url')).toHaveLength(1);
  expect(await readPublicStatements(fixture.stack, createdId!, 'schema:sameAs')).toHaveLength(1);

  await continuation.click();
  await page.waitForURL((url) => url.pathname.includes(`/subjects/${createdId}/`));
  await hydrate(page);
  expect(await readPublicStatements(fixture.stack, fixture.parent.id, storyArcProperty)).toEqual([]);
  await page.close();
});
