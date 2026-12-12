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
let addon: NativeClassificationSubject;

beforeAll(async () => {
  fixture = await startCatalogueClassificationFixture();
  addon = await createClassificationSubject(fixture.stack, 'wd:Q209163', 'addon');
}, 600_000);

afterAll(async () => fixture?.close(), 180_000);

test('Add-on classification correction reviews two changed fields, copies evidence, and selects one native candidate', async () => {
  const page = await openClassificationEditor(fixture, addon, 'Add-on classifications');
  const scope = page.locator('[data-addon-classification]');
  const source = await editClassification(page, 'schema:gamePlatform', 'game platform', fixture.concept);
  await citeClassification(source, `${fixture.citation}/platform`);
  const destination = await editClassification(page, 'schema:genre', 'genre', fixture.concept);
  await citeClassification(destination, `${fixture.citation}/genre`);
  await copyClassificationCitation(source, /^genre\b/);
  const copied = destination.getByRole('group', { name: 'Citations 2', exact: true });
  const url = copied.getByRole('textbox', { name: 'URL', exact: true });
  await ui(url).toHaveValue(`${fixture.citation}/platform`);

  const reviewButton = scope.getByRole('button', { name: 'Review included changes', exact: true });
  await reviewButton.click();
  const review = scope.locator('[data-classification-review]');
  await ui(review.getByRole('heading', { name: 'game platform', exact: true })).toBeVisible();
  await ui(review.getByRole('heading', { name: 'genre', exact: true })).toBeVisible();
  await review
    .locator('[data-classification-change="schema:gamePlatform"]')
    .getByRole('button', { name: 'Open this field', exact: true })
    .click();
  await source.getByRole('textbox', { name: 'URL', exact: true }).fill(`${fixture.citation}/repaired`);
  await ui(scope.getByRole('button', { name: 'Submit included changes or retry unresolved' })).toBeDisabled();
  await reviewButton.click();
  await fixture.stack.flushKernelRequests();
  await submitClassifications(scope, 2);

  const proposals = await classificationProposals(fixture.stack, addon.id, 2);
  const original = proposals.get('schema:gamePlatform')!;
  const reused = proposals.get('schema:genre')!;
  expect(original.value.content).toBe(fixture.concept.id);
  expect(reused.value.content).toBe(fixture.concept.id);
  expect(original.references[0]!.parts[0]!.value.content).toBe(`${fixture.citation}/repaired`);
  expect(reused.references.map((group) => group.parts[0]!.value.content)).toEqual([
    `${fixture.citation}/genre`,
    `${fixture.citation}/platform`,
  ]);

  await acceptAndSelect(fixture, addon, source, 'schema:gamePlatform');
  await source.getByRole('button', { name: 'Load current selection', exact: true }).click();
  await readClassificationResults(scope, 'game platform', 'genre');
  expect(await readPublicStatements(fixture.stack, addon.id, 'schema:genre')).toEqual([]);
  expect(await candidatePosts(fixture.stack, addon.id)).toHaveLength(2);
  await page.close();
});
