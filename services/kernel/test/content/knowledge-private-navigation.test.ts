import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { knowledgeSiblingQuery } from '../../src/content/knowledge-commands.ts';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import { routeOf } from '../../src/route/route.ts';
import { checkStatement } from '../support/partition-binding.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;

beforeEach(async () => {
  fixture = await postPublicationFixture();
});

afterEach(async () => {
  await fixture?.close();
});

function documentInput(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] };
}

function withCursor(path: string, cursor: string) {
  return `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`;
}

test('owners reload paged notebooks and current outlines, then review publication CAS from the private read', async () => {
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Reloadable knowledge navigation' },
  });
  const accountId = fixture.author.actor.accountId;
  const notebook = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Research notes',
  });
  const secondNotebook = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Reference notes',
  });

  const documents: Record<string, string>[] = [];
  let structureRevisionId = notebook.structureRevisionId as string;
  for (let index = 0; index < 52; index++) {
    const created = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
      ...documentInput(`Outline ${String(index + 1).padStart(2, '0')}`),
      expectedStructureRevisionId: structureRevisionId,
      parentPlacementId: null,
    });
    documents.push(created);
    structureRevisionId = created.structureRevisionId as string;
  }

  const inventoryPath = `/v1/accounts/${accountId}/knowledge/notebooks?limit=1`;
  const firstInventory = await fixture.call('GET', inventoryPath);
  expect(firstInventory.status).toBe(200);
  expect(firstInventory.value.notebooks).toHaveLength(1);
  expect(firstInventory.value.next).toEqual(expect.any(String));
  const secondInventory = await fixture.call('GET', withCursor(inventoryPath, firstInventory.value.next));
  expect(secondInventory.status).toBe(200);
  expect(secondInventory.value.notebooks).toHaveLength(1);
  expect(secondInventory.value.next).toBeNull();
  const inventoried = [...firstInventory.value.notebooks, ...secondInventory.value.notebooks];
  expect(inventoried.map(({ notebookId }: { notebookId: string }) => notebookId).sort()).toEqual(
    [notebook.notebookId, secondNotebook.notebookId].sort(),
  );
  const expectedInventoryOrder = [...inventoried].sort(
    (left, right) =>
      Date.parse(right.createdAt) - Date.parse(left.createdAt) || left.notebookId.localeCompare(right.notebookId),
  );
  expect(inventoried.map(({ notebookId }: { notebookId: string }) => notebookId)).toEqual(
    expectedInventoryOrder.map(({ notebookId }: { notebookId: string }) => notebookId),
  );
  expect((await fixture.call('GET', `/v1/accounts/${accountId}/knowledge/notebooks?limit=51`)).status).toBe(400);
  expect(
    (await fixture.call('GET', `/v1/accounts/${accountId}/knowledge/notebooks`, undefined, { other: true })).status,
  ).toBe(404);

  const outlinePath = `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/outline?limit=50`;
  const initialOutline = await fixture.call('GET', outlinePath);
  expect(initialOutline.status).toBe(200);
  expect(initialOutline.value.structureRevisionId).toBe(structureRevisionId);
  expect(initialOutline.value.placements).toHaveLength(50);
  expect(initialOutline.value.next).toEqual(expect.any(String));

  const child = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...documentInput('Outline 20'),
    body: fromPlainText('Outline 20\n' + 'Earlier lines. '.repeat(300) + 'Keep the brass key here.'),
    expectedStructureRevisionId: structureRevisionId,
    parentPlacementId: documents[0]!.placementId,
  });
  const staleOutline = await fixture.call('GET', withCursor(outlinePath, initialOutline.value.next));
  expect(staleOutline.status).toBe(409);
  expect(staleOutline.value.code).toBe('stale_cursor');

  const currentFirstOutline = await fixture.call('GET', outlinePath);
  expect(currentFirstOutline.value.structureRevisionId).toBe(child.structureRevisionId);
  expect(currentFirstOutline.value.placements).toHaveLength(50);
  const currentSecondOutline = await fixture.call('GET', withCursor(outlinePath, currentFirstOutline.value.next));
  expect(currentSecondOutline.status).toBe(200);
  expect(currentSecondOutline.value.structureRevisionId).toBe(child.structureRevisionId);
  expect(currentSecondOutline.value.placements).toHaveLength(2);
  expect(currentSecondOutline.value.next).toBeNull();
  const outline = [...currentFirstOutline.value.placements, ...currentSecondOutline.value.placements];
  expect(outline.map(({ documentId }: { documentId: string }) => documentId)).toEqual(
    documents.map(({ documentId }) => documentId!),
  );
  expect(
    outline.every(({ parentPlacementId }: { parentPlacementId: string | null }) => parentPlacementId === null),
  ).toBe(true);
  const positions = outline.map(({ position }: { position: string }) => BigInt(position));
  expect(positions.every((position, index) => index === 0 || positions[index - 1]! < position)).toBe(true);

  // A rebalance reads across the 9-to-10 million boundary. Its right window includes the
  // anchor, while a successor probe must skip it and a moving placement must never reappear.
  const anchor = { position: positions[9]!.toString(), placementId: documents[9]!.placementId! };
  const scope = { route: routeOf(notebook.notebookId)!, notebook_id: notebook.notebookId };
  for (const [input, indices] of [
    [{ direction: 'before', omit: documents[8]!.placementId! }, [7, 6]],
    [{ direction: 'from', omit: documents[10]!.placementId! }, [9, 11]],
    [{ direction: 'after' }, [10, 11]],
  ] as const) {
    const statement = knowledgeSiblingQuery(null, { ...input, anchor, limit: 2 });
    expect(await checkStatement(fixture.pool, { sql: statement.sql, params: [...statement.params] })).toEqual({
      bound: true,
      parameter: 'route',
    });
    const rows = await nativeSourceQuery(fixture.pool, statement, scope);
    expect(rows.map((row) => [row.placement_id, row.position])).toEqual(
      indices.map((index) => [documents[index]!.placementId, positions[index]!.toString()]),
    );
  }

  const nestedTail = knowledgeSiblingQuery(documents[0]!.placementId!, { direction: 'before', limit: 1 });
  expect((await nativeSourceQuery(fixture.pool, nestedTail, scope)).map((row) => row.placement_id)).toEqual([
    child.placementId,
  ]);

  const nestedOutline = await fixture.call(
    'GET',
    `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/outline?parentPlacementId=${documents[0]!.placementId}`,
  );
  expect(nestedOutline.status).toBe(200);
  expect(nestedOutline.value.parentPlacementId).toBe(documents[0]!.placementId);
  expect(nestedOutline.value.placements).toMatchObject([
    { placementId: child.placementId, documentId: child.documentId, parentPlacementId: documents[0]!.placementId },
  ]);

  // The second identical title belongs to a different branch. Neither title nor rank identifies the target.
  const titles = outlinePath.replace('limit=50', 'limit=1&titlePrefix=oUtLiNe%2020');
  const firstHit = await fixture.call('GET', titles);
  expect(firstHit.value.next).toEqual(expect.any(String));
  const nextHit = withCursor(titles, firstHit.value.next);
  const tail = await fixture.call('GET', nextHit);
  expect(tail.value.next).toBeNull();
  const pair = [...firstHit.value.placements, ...tail.value.placements];
  expect(pair).toHaveLength(2);
  expect(pair).toContainEqual(expect.objectContaining({ documentId: child.documentId, ancestors: ['Outline 01'] }));
  expect(pair).toContainEqual(expect.objectContaining({ documentId: documents[19]!.documentId, ancestors: [] }));
  expect((await fixture.call('GET', nextHit.replace('%2020', '%2021'))).status).toBe(400);

  // Neither the first outline page nor a title prefix can find this nested sentence.
  const search = outlinePath.replace('/outline?limit=50', '/documents:search');
  const deep = await fixture.call('POST', search, { q: 'BRASS KEY' });
  expect(deep.value.items).toEqual([
    expect.objectContaining({ documentId: child.documentId, revisionId: child.revisionId, text: 'brass key', after: ' here.' }),
  ]);
  const phrase = { q: 'outline' };
  const scan = await fixture.call('POST', search, phrase);
  expect(scan.value.items).toHaveLength(12);
  const cursor = scan.value.next;
  expect((await fixture.call('POST', search, { q: 'brass key', cursor })).status).toBe(400);
  const more = await fixture.call('POST', search, { ...phrase, cursor });
  const hits = [...scan.value.items, ...more.value.items];
  expect(new Set(hits.map((row) => row.documentId)).size).toBe(24);

  const selected = documents[0]!;
  if (!selected.documentId) throw new Error('The selected document must have an ID');
  const privatePath = `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${selected.documentId}`;
  const initialRead = await fixture.call('GET', privatePath);
  expect(initialRead.status).toBe(200);
  expect(initialRead.value.document.publicationId).toBeNull();
  const firstSelection = await fixture.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
    expectedHeadRevisionId: initialRead.value.document.revisionId,
    expectedPublicationId: initialRead.value.document.publicationId,
    revisionId: initialRead.value.document.revisionId,
  });
  const selectedRead = await fixture.call('GET', privatePath);
  expect(selectedRead.value.document.publicationId).toBe(firstSelection.publicationId);
  const firstPublicRead = await fixture.call('GET', `/v1/knowledge/documents/${selected.documentId}`, undefined, {
    anonymous: true,
  });
  expect(firstPublicRead.status).toBe(200);
  expect(firstPublicRead.value.document.revisionId).toBe(selected.revisionId);

  const revised = await fixture.command(
    `/v1/knowledge/documents/${selected.documentId}/revisions:revise`,
    { ...documentInput('Replacement publication'), expectedHeadRevisionId: selectedRead.value.document.revisionId },
    200,
  );
  // An ancestor rename invalidates title paths even when the outline order is unchanged.
  expect((await fixture.call('GET', nextHit)).status).toBe(409);
  const updated = await fixture.call('GET', titles.replace('limit=1', 'limit=2'));
  expect(updated.value.placements).toContainEqual(
    expect.objectContaining({ documentId: child.documentId, ancestors: ['Replacement publication'] }),
  );
  const draftRead = await fixture.call('GET', privatePath);
  expect(draftRead.value.document.revisionId).toBe(revised.revisionId);
  expect(draftRead.value.document.publicationId).toBe(firstSelection.publicationId);
  const replacement = await fixture.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
    expectedHeadRevisionId: draftRead.value.document.revisionId,
    expectedPublicationId: draftRead.value.document.publicationId,
    revisionId: draftRead.value.document.revisionId,
  });
  const replacementRead = await fixture.call('GET', privatePath);
  expect(replacementRead.value.document.publicationId).toBe(replacement.publicationId);
  expect(replacementRead.value.document.publicationId).not.toBe(firstSelection.publicationId);
  const withdrawal = await fixture.command(
    `/v1/knowledge/documents/${selected.documentId}/publication:select`,
    {
      expectedHeadRevisionId: replacementRead.value.document.revisionId,
      expectedPublicationId: replacementRead.value.document.publicationId,
      revisionId: null,
    },
    200,
  );
  expect(withdrawal.publicationId).toBeNull();
  expect((await fixture.call('GET', privatePath)).value.document.publicationId).toBeNull();
  expect(
    (await fixture.call('GET', `/v1/knowledge/documents/${selected.documentId}`, undefined, { anonymous: true }))
      .status,
  ).toBe(404);

  const sibling = documents[1]!;
  const siblingPath = `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${sibling.documentId}`;
  expect((await fixture.call('GET', siblingPath)).value.document.publicationId).toBeNull();
  expect((await fixture.call('GET', siblingPath, undefined, { other: true })).status).toBe(404);
  expect(
    (await fixture.call('GET', `/v1/knowledge/documents/${sibling.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(404);

  const accountRoute = routeOf(accountId)!;
  await fixture.pool.query(
    'UPDATE access.account SET minimum_authn_epoch=minimum_authn_epoch+1 WHERE route=$1 AND account_id=$2',
    [accountRoute, accountId],
  );
  const revoked = await fixture.call('GET', privatePath);
  expect(revoked.status).toBe(401);
  expect(revoked.value.code).toBe('invalid_credentials');
});

test('the private outline filters by the current document application of a general Subject', async () => {
  const { subject: anchor } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Notebook outline anchor' },
  });
  const { subject: applied } = await fixture.command('/v1/subjects', {
    type: 'schema:Person',
    labels: { en: 'Person referenced by this notebook' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', { subjectId: anchor.id, title: 'Applications' });
  const first = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...documentInput('Referenced person'),
    subjectIds: [applied.id],
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...documentInput('Unrelated outline entry'),
    expectedStructureRevisionId: first.structureRevisionId,
    parentPlacementId: null,
  });
  const outline = `/v1/accounts/${fixture.author.actor.accountId}/knowledge/notebooks/${notebook.notebookId}/outline`;
  const filtered = `${outline}?appliedSubjectId=${applied.id}`;
  const matched = await fixture.call('GET', filtered);
  expect(matched.status).toBe(200);
  expect(matched.value.placements).toEqual([expect.objectContaining({ documentId: first.documentId })]);
  expect((await fixture.call('GET', filtered, undefined, { other: true })).status).toBe(404);
  await fixture.command(
    `/v1/knowledge/documents/${first.documentId}/revisions:revise`,
    {
      ...documentInput('The association was removed'),
      expectedHeadRevisionId: first.revisionId,
    },
    200,
  );
  const empty = await fixture.call('GET', filtered);
  expect(empty.status).toBe(200);
  expect(empty.value.placements).toEqual([]);
  expect((await fixture.call('GET', outline)).value.placements).toHaveLength(2);
});
