import { expect } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { addCitationPart, retryCreationWithCopiedCitation } from './catalogue-creation-fixture.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('game-create-review');

suite.test('Game creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/game' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/game`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'video game');
  const token = crypto.randomUUID().slice(0, 8);
  const source = `https://example.org/game-source/${token}`;
  const label = `Native evidenced game ${token}`;
  await page.locator('#create-label-0').fill(label);
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Add fact', exact: true }), 'URL');
  await page.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Add fact', exact: true }), 'language');
  await page.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  const fact = (name: string) =>
    page.locator('[data-slot="game-initial-fact"]').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const urlRow = fact('URL');
  const languageRow = fact('language');
  await urlRow.getByRole('textbox', { name: 'URL', exact: true }).fill(`https://example.org/game/${token}`);
  await languageRow.getByLabel('Value', { exact: true }).fill('ja');
  await urlRow.getByRole('button', { name: 'Add citation', exact: true }).click();
  const urlRefs = urlRow.getByRole('group', { name: /Citations 1/ });
  await addCitationPart(urlRefs, 'URL', source);
  await addCitationPart(urlRefs, 'language', 'en');
  await languageRow.getByRole('button', { name: 'Add citation', exact: true }).click();
  await addCitationPart(
    languageRow.getByRole('group', { name: 'Citations 1', exact: true }),
    'URL',
    `https://example.org/language-source/${token}`,
  );

  await retryCreationWithCopiedCitation(stack, page, {
    urlRefs,
    languageRow,
    source,
    label,
    reviewTitle: m.game_profile_review_title(),
    expectedType: 'schema:VideoGame',
  });
});
