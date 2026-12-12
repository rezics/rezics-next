import { expect } from 'bun:test';
import { m } from '../../src/paraglide/messages.js';
import type { Page } from 'playwright';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { addCitationPart, retryCreationWithCopiedCitation } from './catalogue-creation-fixture.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('screen-create-review');

async function addFact(page: Page, label: string) {
  const facts = page.getByRole('group', { name: 'Optional initial facts' });
  await chooseBrowserSelect(facts.getByRole('combobox', { name: 'Add fact', exact: true }), label);
  await facts.getByRole('button', { name: 'Add', exact: true, disabled: false }).click();
  return facts.locator('section').filter({ has: page.getByRole('heading', { name: label, exact: true }) });
}

suite.test('Screen creation reviews grouped evidence, copies a reference, and retries unknown delivery with the same key', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/screen' });
  expect(journey.url).toBe(`${stack.web}/en/catalogue/screen`);
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(60_000);
  await page.locator('form').waitFor({ state: 'visible' });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'film');
  const token = crypto.randomUUID().slice(0, 8);
  const source = `https://example.org/film-source/${token}`;
  const label = `Native evidenced film ${token}`;
  await page.locator('#create-label-0').fill(label);
  const urlRow = await addFact(page, 'URL');
  const languageRow = await addFact(page, 'language');
  await urlRow.getByLabel('URL', { exact: true }).first().fill(`https://example.org/film/${token}`);
  const urlRefs = urlRow.getByRole('group', { name: /Citations 1/ });
  await urlRefs.getByLabel('URL', { exact: true }).fill(source);
  await addCitationPart(urlRefs, 'language', 'en');
  await languageRow.getByRole('textbox', { name: 'Value', exact: true }).fill('ja');
  await languageRow
    .getByRole('group', { name: 'Citations 1', exact: true })
    .getByRole('textbox', { name: 'URL' })
    .fill(`https://example.org/language-source/${token}`);

  await retryCreationWithCopiedCitation(stack, page, {
    urlRefs,
    languageRow,
    source,
    label,
    reviewTitle: m.screen_profile_review_title(),
    expectedType: 'schema:Movie',
  });
});
