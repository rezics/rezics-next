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
let storyArc: NativeClassificationSubject;

beforeAll(async () => {
  fixture = await startCatalogueClassificationFixture();
  storyArc = await createClassificationSubject(fixture.stack, 'wd:Q2620972', 'story-arc');
}, 600_000);

afterAll(async () => fixture?.close(), 180_000);

test('StoryArc corrections review admitted holders, copy evidence independently, and reread only explicit selection', async () => {
  const page = await openClassificationEditor(fixture, storyArc);
  const scope = page.getByRole('region', { name: 'Arc classifications', exact: true });
  const source = await editClassification(page, 'schema:genre', 'genre', fixture.concept);
  await citeClassification(source, `${fixture.citation}/genre`, 'en');
  const destination = await editClassification(page, 'schema:keywords', 'keywords', fixture.concept);
  await copyClassificationCitation(source, /^keywords\b/);
  const copied = destination.getByRole('group', { name: 'Citations 1', exact: true });
  const url = copied.getByRole('textbox', { name: 'URL', exact: true });
  await ui(url).toHaveValue(`${fixture.citation}/genre`);
  await url.fill(`${fixture.citation}/keywords`);

  const reviewButton = scope.getByRole('button', { name: 'Review included changes', exact: true });
  await reviewButton.click();
  const review = scope.locator('[data-classification-review]');
  await ui(review.getByRole('heading', { name: 'genre', exact: true })).toBeVisible();
  await ui(review.getByRole('heading', { name: 'keywords', exact: true })).toBeVisible();
  await fixture.stack.flushKernelRequests();
  await submitClassifications(scope, 2);

  const proposals = await classificationProposals(fixture.stack, storyArc.id, 2);
  for (const field of ['genre', 'keywords']) {
    const statement = proposals.get(`schema:${field}`)!;
    expect(statement.value.content).toBe(fixture.concept.id);
    expect(statement.references).toEqual([
      {
        parts: [
          { property: { id: 'schema:url' }, value: { type: 'value', content: `${fixture.citation}/${field}` } },
          { property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } },
        ],
      },
    ]);
  }

  await acceptAndSelect(fixture, storyArc, source, 'schema:genre');
  await source.getByRole('button', { name: 'Load current selection', exact: true }).click();
  await readClassificationResults(scope, 'genre', 'keywords');
  expect(await readPublicStatements(fixture.stack, storyArc.id, 'schema:keywords')).toEqual([]);
  expect(await candidatePosts(fixture.stack, storyArc.id)).toHaveLength(2);
  await page.close();
});
