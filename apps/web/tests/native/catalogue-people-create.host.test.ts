import { expect } from 'bun:test';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import { catalogueCreationSuite } from './catalogue-creation-suite.ts';

const suite = catalogueCreationSuite('catalogue-people-create');

suite.test('the ordinary People route creates and independently reads an Organization from released metadata', async ({ stack, auth }) => {
  const journey = await auth.signIn('alice', { returnTo: '/en/catalogue/people' });
  const page = journey.context.pages().at(-1)!;
  page.setDefaultTimeout(30_000);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await chooseBrowserSelect(page.getByRole('combobox', { name: 'Type', exact: true }), 'organization');
  const label = `Native organization profile ${crypto.randomUUID()}`;
  await page.getByLabel('Name', { exact: true }).fill(label);
  const submit = page.getByRole('button', { name: 'Create subject', exact: true });
  await submit.click();
  await page.locator('[data-people-create-review]').waitFor({ state: 'visible' });
  await submit.click();
  await page.waitForURL((url) => url.pathname.includes('/subjects/'));
  const id = new URL(page.url()).pathname.match(/^\/en\/subjects\/([^/]+)/)?.[1];
  if (!id) throw new Error('Expected the created Organization reader URL');
  await stack.syncKernelRequests();

  const requests = stack.kernelRequests();
  const posts = requests.filter((request) => {
    if (request.method !== 'POST' || request.url !== '/v1/subjects' || !request.body) return false;
    return (JSON.parse(request.body) as { labels?: { en?: string } }).labels?.en === label;
  });
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0]!.body!)).toMatchObject({ type: 'schema:Organization', labels: { en: label } });
  expect(
    requests.some(
      (request) =>
        request.method === 'GET' &&
        request.url.split('?')[0] === `/v1/subjects/${id}` &&
        request.responseStatus === 200,
    ),
  ).toBe(true);
  await page.close();
});
