import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;

beforeAll(async () => {
  fixture = await postPublicationFixture();
});

afterAll(async () => {
  await fixture?.close();
});

test('an owner renames the exact notebook revision and can replay the receipt after another rename', async () => {
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Notebook rename' },
  });
  const { notebookId, structureRevisionId } = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Research',
  });
  const document = await fixture.command(`/v1/knowledge/notebooks/${notebookId}/documents`, {
    title: 'Observation',
    body: fromPlainText('Observation'),
    licence: 'MIT',
    subjectIds: [],
    expectedStructureRevisionId: structureRevisionId,
    parentPlacementId: null,
  });
  const accountId = fixture.author.actor.accountId;
  const notebookPath = `/v1/accounts/${accountId}/knowledge/notebooks/${notebookId}`;
  const renamePath = `/v1/knowledge/notebooks/${notebookId}:rename`;

  const initial = await fixture.call('GET', notebookPath);
  expect(initial.status).toBe(200);
  expect(initial.value).toEqual({
    notebookId,
    subjectId: subject.id,
    title: 'Research',
    metadataRevisionId: expect.any(String),
    unshared: true,
  });
  const input = { title: 'Field research', expectedMetadataRevisionId: initial.value.metadataRevisionId };
  const key = crypto.randomUUID();
  expect((await fixture.call('GET', notebookPath, undefined, { other: true })).status).toBe(404);
  expect((await fixture.call('POST', renamePath, input, { other: true, key })).status).toBe(404);

  const first = await fixture.call('POST', renamePath, input, { key });
  expect(first.status).toBe(200);
  expect(first.value).toEqual({ notebookId, metadataRevisionId: expect.any(String) });
  expect(first.value.metadataRevisionId).not.toBe(initial.value.metadataRevisionId);
  expect((await fixture.call('POST', renamePath, input)).status).toBe(412);
  const sameTitle = await fixture.call('POST', renamePath, {
    title: input.title,
    expectedMetadataRevisionId: first.value.metadataRevisionId,
  });
  expect(sameTitle).toEqual(first);

  const laterTitle = 'Observations';
  const later = await fixture.call('POST', renamePath, {
    title: laterTitle,
    expectedMetadataRevisionId: first.value.metadataRevisionId,
  });
  expect(later.status).toBe(200);
  expect(later.value.metadataRevisionId).not.toBe(first.value.metadataRevisionId);
  expect(await fixture.call('POST', renamePath, input, { key })).toEqual(first);
  expect((await fixture.call('POST', renamePath, { ...input, title: laterTitle }, { key })).status).toBe(422);

  const metadata = await fixture.call('GET', notebookPath);
  expect(metadata.value).toEqual({ ...later.value, subjectId: subject.id, title: laterTitle, unshared: true });
  const inventory = await fixture.call('GET', `/v1/accounts/${accountId}/knowledge/notebooks`);
  expect(inventory.value.notebooks).toContainEqual(
    expect.objectContaining({ notebookId, title: laterTitle, structureRevisionId: document.structureRevisionId }),
  );
  const read = await fixture.call('GET', `${notebookPath}/documents/${document.documentId}`);
  expect(read.status).toBe(200);
  expect(read.value.document).toMatchObject({
    notebookId,
    documentId: document.documentId,
    revisionId: document.revisionId,
  });
});
