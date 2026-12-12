import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { expect as ui } from 'playwright/test';
import {
  startCatalogueClassificationFixture,
  type NativeClassificationFixture,
  type NativeClassificationSubject,
} from './catalogue-classification-fixture.ts';
import {
  acceptAndSelect,
  candidatePosts,
  citeClassification,
  classificationProposals,
  copyClassificationCitation,
  createClassificationSubject,
  editClassification,
  openClassificationEditor,
  readClassificationResults,
  submitClassifications,
} from './catalogue-classification-journey.ts';
import { readPublicStatements } from './catalogue-relations-fixture.ts';

setDefaultTimeout(900_000);

let fixture: NativeClassificationFixture;
let game: NativeClassificationSubject;
let platform: NativeClassificationSubject;

beforeAll(async () => {
  fixture = await startCatalogueClassificationFixture();
  game = await createClassificationSubject(fixture.stack, 'schema:VideoGame', 'game');
  platform = await createConcept(`Native game platform ${crypto.randomUUID().slice(0, 8)}`);
  await waitForSuggestion(platform);
}, 600_000);

afterAll(async () => fixture?.close(), 180_000);

async function json<T>(response: Response, status: number, action: string): Promise<T> {
  const text = await response.text();
  expect(response.status, `${action}: ${text}`).toBe(status);
  return JSON.parse(text) as T;
}

async function createConcept(label: string): Promise<NativeClassificationSubject> {
  const created = await json<{ subject: { id: string; type: string } }>(
    await fixture.stack.kernel(
      '/v1/subjects',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': `"${crypto.randomUUID()}"` },
        body: JSON.stringify({ type: 'skos:Concept', labels: { en: label } }),
      },
      'editor',
    ),
    201,
    `POST /v1/subjects skos:Concept ${label}`,
  );
  return { id: created.subject.id, type: created.subject.type, label, path: '' };
}

async function waitForSuggestion(subject: NativeClassificationSubject): Promise<void> {
  const until = Date.now() + 60_000;
  const query = `/v1/subjects:suggest?q=${encodeURIComponent(subject.label)}&limit=10&languages=en`;
  while (Date.now() < until) {
    const response = await fixture.stack.kernel(query);
    if (response.status === 200) {
      const body = (await response.json()) as { subjects?: { id: string }[] };
      if (body.subjects?.some((item) => item.id === subject.id)) return;
    }
    await Bun.sleep(250);
  }
  throw new Error(`Native suggestions did not include ${subject.type} ${subject.id}`);
}

test('Game classification reuses evidence, reviews independent native candidates, then selects and rereads current assertions', async () => {
  const page = await openClassificationEditor(fixture, game, 'Platforms and classifications');
  const source = await editClassification(
    page,
    'schema:gamePlatform',
    'game platform',
    platform,
    'Propose another value',
  );
  const scope = page.locator('details').filter({ has: source });
  await citeClassification(source, `${fixture.citation}/platform`);
  const genre = await editClassification(page, 'schema:genre', 'genre', fixture.concept, 'Propose another value');
  await copyClassificationCitation(source, /^genre\b/);
  await ui(genre.getByRole('textbox', { name: 'URL', exact: true })).toHaveValue(`${fixture.citation}/platform`);

  const review = scope.locator('[data-fact-review]');
  await ui(review.getByRole('heading', { name: 'game platform', exact: true })).toBeVisible();
  await review
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'genre', exact: true }) })
    .getByRole('button', { name: 'Open this field', exact: true })
    .click();
  await ui(scope.getByRole('button', { name: 'Submit included changes or retry unresolved' })).toBeDisabled();
  await scope.getByRole('button', { name: 'Review included changes', exact: true }).click();
  await fixture.stack.flushKernelRequests();
  await submitClassifications(scope, 2);

  const proposals = await classificationProposals(fixture.stack, game.id, 2);
  const platformProposal = proposals.get('schema:gamePlatform')!;
  expect(platformProposal.value.content).toBe(platform.id);
  expect(proposals.get('schema:genre')!.value.content).toBe(fixture.concept.id);
  expect(proposals.get('schema:genre')!.references).toEqual(platformProposal.references);

  // Game retires the comparison while reloading the whole work after selection.
  await acceptAndSelect(fixture, game, genre, 'schema:genre', () =>
    readClassificationResults(scope, 'genre', 'game platform'),
  );
  expect(await readPublicStatements(fixture.stack, game.id, 'schema:gamePlatform')).toEqual([]);
  expect(await candidatePosts(fixture.stack, game.id)).toHaveLength(2);
  await page.close();
});
