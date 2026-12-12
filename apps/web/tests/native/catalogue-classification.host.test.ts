import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { expect as ui } from 'playwright/test';
import { m } from '../../src/paraglide/messages.js';
import {
  startCatalogueClassificationFixture,
  type NativeClassificationFixture,
} from './catalogue-classification-fixture.ts';
import {
  acceptAndSelect,
  candidatePosts,
  citeClassification,
  classificationProposals,
  editClassification,
  openClassificationEditor,
  submitClassifications,
} from './catalogue-classification-journey.ts';
import { readPublicStatements } from './catalogue-relations-fixture.ts';

setDefaultTimeout(900_000);

let fixture: NativeClassificationFixture;

beforeAll(async () => {
  fixture = await startCatalogueClassificationFixture();
}, 600_000);

afterAll(async () => fixture?.close(), 180_000);

test('Manga retains the exact denied proposal and only publishes after explicit selection', async () => {
  const { manga, stack, concept } = fixture;
  const page = await openClassificationEditor(fixture, manga);
  const genre = await editClassification(page, 'schema:genre', 'genre', concept);
  await citeClassification(genre, fixture.citation);

  await stack.flushKernelRequests();
  await stack.injectKernelFailureOnce({
    method: 'POST',
    path: `/v1/subjects/${manga.id}/candidates`,
    status: 403,
    body: JSON.stringify({
      type: 'https://rezics.com/problems/forbidden',
      title: 'Forbidden',
      status: 403,
      code: 'forbidden',
      retryable: false,
      effect_status: 'not_applied',
      request_id: crypto.randomUUID(),
    }),
  });
  await genre.getByRole('button', { name: 'Submit proposal', exact: true }).click();
  await ui(genre.getByRole('alert')).toContainText('You cannot propose this correction');
  const denied = await candidatePosts(stack, manga.id);
  expect(denied).toHaveLength(1);
  expect(denied[0]!.failure?.status).toBe(403);
  expect(await readPublicStatements(stack, manga.id, 'schema:genre')).toEqual([]);

  await genre.getByRole('button', { name: m.correction_retry(), exact: true }).click();
  await ui(genre.getByRole('button', { name: 'Review this proposal', exact: true })).toBeVisible();
  const posts = await candidatePosts(stack, manga.id);
  expect(posts).toHaveLength(2);
  expect(posts[1]!.responseStatus).toBe(201);
  expect(posts[1]!.idempotencyKey).toBeTruthy();
  expect(posts[1]!.idempotencyKey).toBe(denied[0]!.idempotencyKey);
  expect(posts[1]!.body).toBe(denied[0]!.body);
  expect(JSON.parse(posts[1]!.body!)).toMatchObject({
    statement: { property: { id: 'schema:genre' }, value: { content: concept.id } },
  });
  await acceptAndSelect(fixture, manga, genre, 'schema:genre');
  expect(await candidatePosts(stack, manga.id)).toHaveLength(2);
  await page.close();
});

test('Album admits an independent field proposal and Screen reviews a single included change', async () => {
  const { album, screen, stack } = fixture;
  for (const subject of [album, screen]) {
    const page = await openClassificationEditor(fixture, subject, subject === screen ? 'Classification' : undefined);
    const genre = await editClassification(page, 'schema:genre', 'genre', fixture.concept);
    await citeClassification(genre, fixture.citation);
    if (subject === screen) {
      const scope = page.locator('details').filter({ has: genre });
      await scope.getByRole('button', { name: 'Review included changes', exact: true }).click();
      await submitClassifications(scope, 1);
    } else {
      await genre.getByRole('button', { name: 'Submit proposal', exact: true }).click();
      await ui(genre.getByRole('button', { name: 'Review this proposal', exact: true })).toBeVisible();
    }

    const proposals = await classificationProposals(stack, subject.id, 1);
    expect(proposals.get('schema:genre')!.value.content).toBe(fixture.concept.id);
    expect(await readPublicStatements(stack, subject.id, 'schema:genre')).toEqual([]);
    await page.close();
  }
});
