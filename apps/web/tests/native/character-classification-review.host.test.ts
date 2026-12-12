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
let character: NativeClassificationSubject;

beforeAll(async () => {
  fixture = await startCatalogueClassificationFixture();
  character = await createClassificationSubject(fixture.stack, 'wd:Q95074', 'character');
}, 600_000);

afterAll(async () => fixture?.close(), 180_000);

test('Character classification correction reviews two changed fields, copies evidence, and selects one native candidate', async () => {
  const page = await openClassificationEditor(fixture, character);
  await ui(page.getByRole('heading', { name: character.label, exact: true })).toBeVisible();
  const scope = page.locator('[id$="-traits"]');
  const source = await editClassification(page, 'schema:keywords', 'keywords', fixture.concept);
  await citeClassification(source, `${fixture.citation}/keywords`);
  const destination = await editClassification(page, 'schema:gender', 'gender', fixture.concept);
  await citeClassification(destination, `${fixture.citation}/gender`);
  await copyClassificationCitation(source, /^gender\b/);
  const copied = destination.getByRole('group', { name: 'Citations 2', exact: true });
  const url = copied.getByRole('textbox', { name: 'URL', exact: true });
  await ui(url).toHaveValue(`${fixture.citation}/keywords`);

  const reviewButton = scope.getByRole('button', { name: 'Review included changes', exact: true });
  await reviewButton.click();
  const review = scope.locator('[data-classification-review]');
  await ui(review.getByRole('heading', { name: 'keywords', exact: true })).toBeVisible();
  await ui(review.getByRole('heading', { name: 'gender', exact: true })).toBeVisible();
  await review
    .locator('[data-classification-change="schema:keywords"]')
    .getByRole('button', { name: 'Open this field', exact: true })
    .click();
  await source.getByRole('textbox', { name: 'URL', exact: true }).fill(`${fixture.citation}/repaired`);
  await ui(scope.getByRole('button', { name: 'Submit included changes or retry unresolved' })).toBeDisabled();
  await reviewButton.click();
  await fixture.stack.flushKernelRequests();
  await submitClassifications(scope, 2);

  const proposals = await classificationProposals(fixture.stack, character.id, 2);
  const original = proposals.get('schema:keywords')!;
  const reused = proposals.get('schema:gender')!;
  expect(original.value.content).toBe(fixture.concept.id);
  expect(reused.value.content).toBe(fixture.concept.id);
  expect(original.references[0]!.parts[0]!.value.content).toBe(`${fixture.citation}/repaired`);
  expect(reused.references.map((group) => group.parts[0]!.value.content)).toEqual([
    `${fixture.citation}/gender`,
    `${fixture.citation}/keywords`,
  ]);

  await acceptAndSelect(fixture, character, source, 'schema:keywords');
  await source.getByRole('button', { name: 'Load current selection', exact: true }).click();
  await readClassificationResults(scope, 'keywords', 'gender');
  expect(await readPublicStatements(fixture.stack, character.id, 'schema:gender')).toEqual([]);
  expect(await candidatePosts(fixture.stack, character.id)).toHaveLength(2);
  await page.close();
});
