import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { Pool } from 'pg';
import { commandTimingSnapshot, withCommandTiming } from '../../src/command/timing.ts';
import claimMedia from '../../src/content/claim-knowledge-media.sql';
import { createKnowledgeDiscoverySource } from '../../src/content/knowledge-discovery.ts';
import { advanceKnowledgeLifecycleRestorePage } from '../../src/content/knowledge-lifecycle-work.ts';
import readAncestors from '../../src/content/knowledge-placement-ancestors.sql';
import revisionShare from '../../src/content/knowledge-revision-share.sql';
import { routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof postPublicationFixture>>;
beforeAll(async () => {
  f = await postPublicationFixture();
});
afterAll(async () => {
  await f?.close();
});
const body = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });

async function workspace() {
  const { subject } = await f.command('/v1/subjects', { type: 'skos:Concept', labels: { en: 'Lifecycle' } });
  const notebook = await f.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Private notebook' });
  let structure = notebook.structureRevisionId as string;
  const create = async (title: string, parentPlacementId: string | null = null) => {
    const document = await f.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
      ...body(title),
      expectedStructureRevisionId: structure,
      parentPlacementId,
    });
    structure = document.structureRevisionId;
    return document;
  };
  const privatePath = (id: string) =>
    `/v1/accounts/${f.author.actor.accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${id}`;
  return {
    notebook,
    create,
    privatePath,
    structure: () => structure,
    input: (expectedGeneration: string) => ({ expectedGeneration, expectedStructureRevisionId: structure }),
  };
}

test('independent saves share the notebook while a stale document save loses its head comparison', async () => {
  const w = await workspace();
  const other = await workspace();
  const first = await w.create('First');
  const sibling = await w.create('Sibling');
  const separate = await other.create('Separate');
  const peer = new Pool({ ...f.pool.options, max: 4 });
  try {
    const remote = f.system.createKernelForPool(peer);
    const save = (kernel: typeof remote, note: typeof first, title: string, text: string) =>
      withCommandTiming(async () => {
        const result = await f.call(
          'POST',
          `/v1/knowledge/documents/${note.documentId}/revisions:revise`,
          { ...body(title), expectedHeadRevisionId: note.revisionId, body: fromPlainText(text) },
          { kernel },
        );
        return { note, ...result, timing: commandTimingSnapshot()! };
      });
    const samples = Number(process.env.REZICS_KNOWLEDGE_SAVE_SAMPLES ?? 1);
    if (!Number.isSafeInteger(samples) || samples < 1 || samples > 100) throw new Error('Expected 1–100 save pairs');
    for (const kernel of [f.system.kernel, remote]) {
      for (const [target, name] of [
        [first, 'First'],
        [sibling, 'Sibling'],
        [separate, 'Separate'],
      ] as const) {
        const scope = target === first ? 'document' : target === sibling ? 'notebook' : 'home';
        for (let i = 0; i < samples; i++) {
          const results = await Promise.all([
            save(f.system.kernel, first, 'First', `Left ${scope} ${i}`),
            save(kernel, target, name, `Right ${scope} ${i}`),
          ]);
          for (const { note, status, value, timing } of results) {
            if (samples > 1)
              console.log(
                JSON.stringify({
                  event: 'knowledge_save',
                  pools: kernel === remote ? 2 : 1,
                  scope,
                  status,
                  ...timing,
                }),
              );
            if (status === 200) {
              expect(timing.phases_ms.knowledge_body_prepare).toBeGreaterThan(0);
              expect(timing.phases_ms.knowledge_account_lock).toBeGreaterThan(0);
              expect(timing.phases_ms.knowledge_notebook_lock).toBeGreaterThan(0);
              expect(timing.phases_ms.knowledge_document_lock).toBeGreaterThan(0);
              expect(timing.phases_ms.knowledge_revision_write).toBeGreaterThan(0);
              expect(timing.phases_ms.knowledge_media_claim).toBeGreaterThan(0);
              expect(timing.phases_ms.event_fence).toBeGreaterThan(0);
              expect(timing.phases_ms.commit).toBeGreaterThan(0);
              note.revisionId = value.revisionId;
            } else if (kernel === f.system.kernel && status === 412) {
              // The local gate orders these attempts. The stale writer stops at the locked head.
              expect(timing.phases_ms.knowledge_document_lock).toBeGreaterThan(0);
              expect(timing.phases_ms.event_fence).toBe(0);
              expect(timing.phases_ms.commit).toBe(0);
            }
          }
          expect(results.map(({ status }) => status).sort()).toEqual(target === first ? [200, 412] : [200, 200]);
        }
      }
    }
    for (const [note, folder] of [
      [first, w],
      [sibling, w],
      [separate, other],
    ] as const) {
      const read = await f.call('GET', folder.privatePath(note.documentId));
      expect(read.value.document.revisionId).toBe(note.revisionId);
    }
  } finally {
    await peer.end();
  }
});

test('body saves share the notebook lock while structure and title changes require exclusive access', async () => {
  const w = await workspace();
  const note = await w.create('Note');
  const path = `/v1/knowledge/documents/${note.documentId}/revisions:revise`;
  const save = (title: string, expectedHeadRevisionId: string) =>
    f.call('POST', path, { ...body(title), expectedHeadRevisionId, body: fromPlainText(crypto.randomUUID()) });
  const trace = observeSql(f.pool);
  try {
    let head = note.revisionId;
    for (const title of ['Note', 'Renamed']) {
      // Even a text-only revision claims its empty media set before returning.
      const barrier = trace.hold({ statement: claimMedia['~standard'].query.text }, 'after');
      const pending = save(title, head);
      try {
        await Promise.race([
          barrier.entered,
          pending.then(() => {
            throw new Error('Save skipped media claims');
          }),
        ]);
        // Probe the actual lock without sleeping or waiting out the command deadline.
        const address = [routeOf(note.documentId), w.notebook.notebookId];
        const row = 'SELECT 1 FROM content.knowledge_notebook WHERE route=$1 AND notebook_id=$2';
        expect((await f.pool.query(row + ' FOR SHARE SKIP LOCKED', address)).rowCount).toBe(title === 'Note' ? 1 : 0);
        expect((await f.pool.query(row + ' FOR UPDATE SKIP LOCKED', address)).rowCount).toBe(0);
      } finally {
        barrier.release();
        const saved = await pending;
        expect(saved.status).toBe(200);
        head = saved.value.revisionId;
      }
    }
  } finally {
    await trace.close();
  }
});

test('a move or ancestor trash that wins the notebook lock invalidates a pending save', async () => {
  const w = await workspace();
  const parent = await w.create('Section');
  const note = await w.create('Note');
  const base = `/knowledge/notebooks/${w.notebook.notebookId}`;
  const metadata = await f.call('GET', `/v1/accounts/${f.author.actor.accountId}${base}`);
  const draft = { ...body('Note'), expectedHeadRevisionId: note.revisionId, body: fromPlainText('New body') };
  const peer = new Pool({ ...f.pool.options, max: 4 });
  const trace = observeSql(f.pool);
  try {
    const kernel = f.system.createKernelForPool(peer);
    let structureRevisionId = w.structure();
    for (const action of ['move', 'trash']) {
      const barrier = trace.hold({ statement: revisionShare.sql }, 'before');
      const unsharedDestination = {
        notebookId: w.notebook.notebookId,
        placementId: note.placementId,
        metadataRevisionId: metadata.value.metadataRevisionId,
        structureRevisionId,
      };
      const pending = f.call(
        'POST',
        `/v1/knowledge/documents/${note.documentId}/revisions:revise`,
        action === 'move' ? { ...draft, unsharedDestination } : draft,
      );
      try {
        await Promise.race([
          barrier.entered,
          pending.then(() => {
            throw new Error('Save skipped the notebook lock');
          }),
        ]);
        const next =
          action === 'move'
            ? await f.call(
                'POST',
                `/v1${base}/placements/${note.placementId}:move`,
                {
                  expectedStructureRevisionId: structureRevisionId,
                  destinationParentPlacementId: parent.placementId,
                  beforePlacementId: null,
                },
                { kernel },
              )
            : await f.call(
                'POST',
                `/v1/knowledge/documents/${parent.documentId}:trash`,
                { expectedGeneration: '0', expectedStructureRevisionId: structureRevisionId },
                { kernel },
              );
        expect(next.status).toBe(200);
        structureRevisionId = next.value.structureRevisionId;
      } finally {
        barrier.release();
        expect((await pending).status).toBe(action === 'move' ? 412 : 404);
      }
    }
    const current = await f.pool.query(
      'SELECT head_revision_id FROM content.knowledge_document WHERE route=$1 AND document_id=$2',
      [routeOf(note.documentId), note.documentId],
    );
    expect(current.rows[0].head_revision_id).toBe(note.revisionId);
  } finally {
    await trace.close();
    await peer.end();
  }
});

async function setLifecycle(documentId: string, sql: string) {
  // Fault/retention fixtures only; all user mutations and disclosure assertions use mounted native routes.
  await f.pool.query(`UPDATE content.knowledge_document SET ${sql} WHERE route=$1 AND document_id=$2`, [
    routeOf(documentId),
    documentId,
  ]);
}

test('current outlines read one parent path per nested page and skip hidden children across a cursor', async () => {
  const w = await workspace();
  const parent = await w.create('Parent');
  const hidden = await w.create('Trashed', parent.placementId);
  const first = await w.create('First', parent.placementId);
  const purging = await w.create('Purging', parent.placementId);
  const purged = await w.create('Purged', parent.placementId);
  const last = await w.create('Last', parent.placementId);
  await f.command(`/v1/knowledge/documents/${hidden.documentId}:trash`, w.input('0'), 200);
  // Isolate each purge fence even if the current head is still present.
  await setLifecycle(purging.documentId, 'purge_started_at=now()');
  await setLifecycle(purged.documentId, 'purge_completed=true');

  const outline = `/v1/accounts/${f.author.actor.accountId}/knowledge/notebooks/${w.notebook.notebookId}/outline`;
  const branch = `${outline}?limit=1&parentPlacementId=${parent.placementId}`;
  const trace = observeSql(f.pool);
  const paths = () =>
    trace.records
      .filter(({ statement }) => statement === readAncestors['~standard'].query.text)
      .map(({ parameters }) => parameters[readAncestors.params.indexOf('placement_id')]);
  try {
    const root = await f.call('GET', outline);
    expect(root.value.placements).toEqual([expect.objectContaining({ documentId: parent.documentId })]);
    expect(paths()).toEqual([]);
    const page = await f.call('GET', branch);
    expect(page.value.placements).toEqual([expect.objectContaining({ documentId: first.documentId })]);
    expect(page.value.next).toEqual(expect.any(String));
    expect(paths()).toEqual([parent.placementId]);
    const tail = await f.call('GET', `${branch}&cursor=${encodeURIComponent(page.value.next)}`);
    expect(tail.value.placements).toEqual([expect.objectContaining({ documentId: last.documentId })]);
    expect(tail.value.next).toBeNull();
    expect(paths()).toEqual([parent.placementId, parent.placementId]);
  } finally {
    await trace.close();
  }
  const search = outline.replace('/outline', '/documents:search');
  const phrase = { q: 'irs' };
  expect((await f.call('POST', search, phrase)).value.items).toEqual([
    expect.objectContaining({ documentId: first.documentId, before: 'F', text: 'irs', after: 't' }),
  ]);
  await f.command(`/v1/knowledge/documents/${parent.documentId}:trash`, w.input('0'), 200);
  expect((await f.call('POST', search, phrase)).value).toMatchObject({ items: [], next: null });
  expect((await f.call('GET', branch)).status).toBe(404);
  // A live leaf's index entry remains after the parent is hidden.
  expect((await f.call('GET', `${outline}?titlePrefix=First`)).value).toMatchObject({ placements: [], next: null });
});

test('the private notebook trash lists searchable recoverable roots and reuses document recovery', async () => {
  const w = await workspace();
  const parent = await w.create('Reading 100% notebook');
  const child = await w.create('Reading 100% nested', parent.placementId);
  const leaf = await w.create('Reading 100% checklist');
  const similar = await w.create('Reading 100X checklist');
  const expired = await w.create('Reading 100% expired');
  const purging = await w.create('Reading 100% purging');
  const active = await w.create('Reading 100% active');
  const otherNotebook = await workspace();
  const outsider = await otherNotebook.create('Reading 100% another notebook');

  for (const document of [child, parent, leaf, similar, expired, purging, outsider]) {
    await f.command(
      `/v1/knowledge/documents/${document.documentId}:trash`,
      document === outsider ? otherNotebook.input('0') : w.input('0'),
      200,
    );
  }
  await f.pool.query(
    "UPDATE core.trash_item SET restore_until=now()-interval '1 second' WHERE kind='knowledge_document' AND resource_id=$1",
    [expired.documentId],
  );
  await setLifecycle(purging.documentId, 'purge_started_at=now()');

  const path = `/v1/accounts/${f.author.actor.accountId}/knowledge/notebooks/${w.notebook.notebookId}/trash`;
  expect((await f.call('GET', path, undefined, { other: true })).status).toBe(404);
  const list = await f.call('GET', path);
  expect(list.status, JSON.stringify(list.value)).toBe(200);
  expect(list.value.documents.map((row: { documentId: string }) => row.documentId).sort()).toEqual(
    [parent.documentId, leaf.documentId, similar.documentId].sort(),
  );
  expect(list.value.next).toBeNull();
  expect(JSON.stringify(list.value)).not.toContain(active.documentId);

  const search = new URLSearchParams({ q: '  reading 100%  ', limit: '1' });
  const first = await f.call('GET', `${path}?${search}`);
  expect(first.status, JSON.stringify(first.value)).toBe(200);
  expect(first.value.documents).toHaveLength(1);
  expect(first.value.next).toEqual(expect.any(String));
  search.set('cursor', first.value.next);
  const second = await f.call('GET', `${path}?${search}`);
  expect(second.status, JSON.stringify(second.value)).toBe(200);
  expect(second.value.documents).toHaveLength(1);
  expect(second.value.next).toBeNull();
  expect([...first.value.documents, ...second.value.documents].map((row) => row.title).sort()).toEqual([
    'Reading 100% checklist',
    'Reading 100% notebook',
  ]);
  search.set('q', 'different');
  expect((await f.call('GET', `${path}?${search}`)).status).toBe(400);

  const leafRow = list.value.documents.find((row: { documentId: string }) => row.documentId === leaf.documentId);
  const point = await f.call('GET', `${w.privatePath(leaf.documentId)}/lifecycle`);
  expect(point.status).toBe(200);
  expect(leafRow).toEqual({
    documentId: leaf.documentId,
    title: 'Reading 100% checklist',
    trashedAt: expect.any(String),
    restoreUntil: point.value.restoreUntil,
  });
  await f.command(
    `/v1/knowledge/documents/${leaf.documentId}:restore`,
    { expectedGeneration: point.value.generation, expectedStructureRevisionId: point.value.structureRevisionId },
    200,
  );
  const refreshed = await f.call('GET', `${path}?q=${encodeURIComponent('Reading 100% checklist')}`);
  expect(refreshed.status).toBe(200);
  expect(refreshed.value).toEqual({ documents: [], next: null });
});

test('native leaf trash fences every representation and lagged discovery; restore retains history without republishing', async () => {
  const w = await workspace();
  const note = await w.create('Private v1');
  const sibling = await w.create('Unrelated branch');
  const privatePath = w.privatePath(note.documentId);
  const v1 = (await f.call('GET', privatePath)).value.document;
  const v2 = await f.command(
    `/v1/knowledge/documents/${note.documentId}/revisions:revise`,
    { ...body('Private v2'), expectedHeadRevisionId: note.revisionId },
    200,
  );
  const publishPath = `/v1/knowledge/documents/${note.documentId}/publication:select`;
  const reviewed = await f.reviewKnowledgePublication(w.notebook.notebookId, note.documentId, {
    expectedHeadRevisionId: v2.revisionId,
    expectedPublicationId: null,
    revisionId: note.revisionId,
  });
  const publication = await f.command(publishPath, reviewed, 200);
  const source = createKnowledgeDiscoverySource({ pool: f.pool, access: f.system.access });
  const context = () => ({ deadline: Date.now() + 30_000 });
  const selection = await source.selected(note.documentId, publication.publicationId, context());
  const { subjectIds, ...identity } = selection!;
  const candidate = { ...identity, subjectId: subjectIds[0]! };
  await setLifecycle(note.documentId, 'legal_hold=true');

  const trashPath = `/v1/knowledge/documents/${note.documentId}:trash`;
  const restorePath = `/v1/knowledge/documents/${note.documentId}:restore`;
  const input = w.input('0');
  expect((await f.call('POST', trashPath, input, { other: true })).status).toBe(404);
  expect((await f.call('POST', trashPath, { ...input, expectedGeneration: '01' })).status).toBe(400);
  const trashed = await f.call('POST', trashPath, input, { key: 'knowledge-trash-replay' });
  expect(trashed.status, JSON.stringify(trashed.value)).toBe(200);
  expect(trashed.value).toMatchObject({ complete: true, reason: null, generation: '1', state: 'trashed' });
  expect(Date.parse(trashed.value.restoreUntil)).toBeGreaterThan(Date.now() + 29 * 86400000);
  expect((await f.call('POST', trashPath, input, { key: 'knowledge-trash-replay' })).value).toEqual(trashed.value);
  expect((await f.call('POST', trashPath, input, { key: 'knowledge-trash-replay', other: true })).status).toBe(404);
  const lifecycle = await f.call('GET', `${privatePath}/lifecycle`);
  expect(lifecycle.status).toBe(200);
  expect(lifecycle.value.generation).toBe('1');
  expect(JSON.stringify(lifecycle.value)).not.toContain('Private');
  expect((await f.call('GET', `${privatePath}/lifecycle`, undefined, { other: true })).status).toBe(404);

  for (const path of [
    privatePath,
    `${privatePath}?revisionId=${note.revisionId}`,
    `${privatePath}/history`,
    `${privatePath}/compare?leftRevisionId=${note.revisionId}&rightRevisionId=${v2.revisionId}`,
    `${privatePath}/export?revisionId=${note.revisionId}`,
  ]) {
    const result = await f.call('GET', path);
    expect(result.status, path).toBe(404);
    expect(JSON.stringify(result.value)).not.toContain(v1.canonicalBytes);
  }
  for (const suffix of ['', `?revisionId=${note.revisionId}`, '/export']) {
    expect(
      (await f.call('GET', `/v1/knowledge/documents/${note.documentId}${suffix}`, undefined, { anonymous: true }))
        .status,
    ).toBe(404);
  }
  expect(await source.selected(note.documentId, publication.publicationId, context())).toBeNull();
  expect(await source.current(candidate, context())).toEqual({ status: 'ready', value: null });
  for (const sourceSelection of [
    { representation: 'public', documentId: note.documentId, revisionId: note.revisionId },
    {
      representation: 'authoring',
      accountId: f.author.actor.accountId,
      notebookId: w.notebook.notebookId,
      documentId: note.documentId,
      revisionId: note.revisionId,
    },
  ]) {
    expect(
      (
        await f.call('POST', `/v1/knowledge/notebooks/${w.notebook.notebookId}/documents:copy`, {
          source: sourceSelection,
          expectedStructureRevisionId: w.structure(),
          parentPlacementId: null,
        })
      ).status,
    ).toBe(404);
  }
  expect(
    (
      await f.call('POST', `/v1/knowledge/documents/${note.documentId}/revisions:revise`, {
        ...body('Cannot edit trash'),
        expectedHeadRevisionId: v2.revisionId,
      })
    ).status,
  ).toBe(404);
  expect((await f.call('POST', publishPath, reviewed)).status).toBe(404);
  expect(
    (
      await f.call('POST', `/v1/knowledge/notebooks/${w.notebook.notebookId}/documents`, {
        ...body('Cannot insert into trash'),
        expectedStructureRevisionId: w.structure(),
        parentPlacementId: note.placementId,
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await f.call('POST', `/v1/knowledge/notebooks/${w.notebook.notebookId}/placements/${note.placementId}:move`, {
        expectedStructureRevisionId: w.structure(),
        destinationParentPlacementId: sibling.placementId,
        beforePlacementId: null,
      })
    ).status,
  ).toBe(404);
  const outlinePath = `/v1/accounts/${f.author.actor.accountId}/knowledge/notebooks/${w.notebook.notebookId}/outline`;
  for (const suffix of ['', `?revisionId=${w.structure()}`]) {
    const outline = await f.call('GET', outlinePath + suffix);
    expect(outline.status).toBe(200);
    expect(outline.value.placements.map((p: { documentId: string }) => p.documentId)).toEqual([sibling.documentId]);
    expect(JSON.stringify(outline.value)).not.toContain('Private v');
  }
  expect((await f.call('GET', w.privatePath(sibling.documentId))).status).toBe(200);
  expect((await f.call('POST', restorePath, w.input('0'))).status).toBe(412);
  // Unrelated work continues; recovery must use the current structure, even when only a sibling changed.
  await w.create('Another unrelated root');
  expect((await f.call('POST', restorePath, { ...input, expectedGeneration: '1' })).status).toBe(412);
  const restored = await f.call('POST', restorePath, w.input('1'), { key: 'knowledge-restore-replay' });
  expect(restored.status, JSON.stringify(restored.value)).toBe(200);
  expect(restored.value).toMatchObject({
    documentId: note.documentId,
    complete: true,
    generation: '2',
    state: 'active',
    restoreUntil: null,
  });
  expect((await f.call('POST', restorePath, w.input('1'), { key: 'knowledge-restore-replay' })).value).toEqual(
    restored.value,
  );
  expect((await f.call('POST', restorePath, w.input('1'))).status).toBe(412);
  expect((await f.call('GET', `${privatePath}?revisionId=${note.revisionId}`)).value.document.canonicalBytes).toBe(
    v1.canonicalBytes,
  );
  const privateHead = (await f.call('GET', privatePath)).value.document;
  expect(privateHead.revisionId).toBe(v2.revisionId);
  expect(privateHead.publicationId).toBeNull();
  expect((await f.call('GET', `${privatePath}/history`)).value.revisions).toHaveLength(2);
  for (const path of [
    `/v1/knowledge/documents/${note.documentId}`,
    `/v1/knowledge/documents/${note.documentId}?revisionId=${note.revisionId}`,
  ])
    expect((await f.call('GET', path, undefined, { anonymous: true })).status).toBe(404);
  expect(await source.current(candidate, context())).toEqual({ status: 'ready', value: null });
  // Even a lagged pointer cannot revive a retired public generation.
  await f.pool.query(
    `UPDATE content.knowledge_document SET current_publication_id=$3 WHERE route=$1 AND document_id=$2`,
    [routeOf(note.documentId), note.documentId, publication.publicationId],
  );
  for (const path of [
    `/v1/knowledge/documents/${note.documentId}`,
    `/v1/knowledge/documents/${note.documentId}?revisionId=${note.revisionId}`,
  ])
    expect((await f.call('GET', path, undefined, { anonymous: true })).status).toBe(404);
  expect(await source.selected(note.documentId, publication.publicationId, context())).toBeNull();
  const republished = await f.selectKnowledgePublication(w.notebook.notebookId, note.documentId, {
    expectedHeadRevisionId: v2.revisionId,
    expectedPublicationId: publication.publicationId,
    revisionId: note.revisionId,
  });
  expect(republished.publicationId).not.toBe(publication.publicationId);
  expect(
    (await f.call('GET', `/v1/knowledge/documents/${note.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(200);
  const state = await f.pool.query(
    `SELECT legal_hold,lifecycle_generation::text FROM content.knowledge_document WHERE route=$1 AND document_id=$2`,
    [routeOf(note.documentId), note.documentId],
  );
  expect(state.rows[0]).toEqual({ legal_hold: true, lifecycle_generation: '2' });
  const events = await f.pool.query(
    `SELECT type,data FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.knowledge.lifecycle.changed.v1' ORDER BY position,event_seq`,
    [note.documentId],
  );
  expect(events.rows.map((e) => e.data.action)).toEqual(['trash', 'restore']);
  expect(JSON.stringify(events.rows)).not.toContain('Private v');
});

test('subtree trash fences descendants and durable restore resumes privately around nested trash', async () => {
  const w = await workspace();
  const root = await w.create('Root');
  const child = await w.create('Child', root.placementId);
  const nested = await w.create('Nested trashed root', child.placementId);
  const nestedChild = await w.create('Nested child', nested.placementId);
  const unrelated = await w.create('Unrelated branch');
  const publish = async (note: { documentId: string; revisionId: string }) =>
    f.selectKnowledgePublication(w.notebook.notebookId, note.documentId, {
      expectedHeadRevisionId: note.revisionId,
      expectedPublicationId: null,
      revisionId: note.revisionId,
    });
  const childPublication = await publish({ documentId: child.documentId, revisionId: child.revisionId });
  await publish({ documentId: nestedChild.documentId, revisionId: nestedChild.revisionId });

  const nestedTrash = await f.call('POST', `/v1/knowledge/documents/${nested.documentId}:trash`, w.input('0'));
  expect(nestedTrash.value).toMatchObject({ complete: true, state: 'trashed', generation: '1' });
  const rootTrash = await f.call('POST', `/v1/knowledge/documents/${root.documentId}:trash`, w.input('0'));
  expect(rootTrash.status).toBe(200);
  expect(rootTrash.value).toMatchObject({ complete: true, reason: null, state: 'trashed', generation: '1' });
  for (const id of [root.documentId, child.documentId, nested.documentId, nestedChild.documentId])
    expect((await f.call('GET', w.privatePath(id))).status).toBe(404);
  expect((await f.call('GET', w.privatePath(unrelated.documentId))).status).toBe(200);
  expect(
    (await f.call('GET', `/v1/knowledge/documents/${child.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(404);

  const restore = await f.call('POST', `/v1/knowledge/documents/${root.documentId}:restore`, w.input('1'));
  expect(restore.value).toMatchObject({
    complete: false,
    reason: 'restoring',
    generation: '2',
    state: 'trashed',
    restoreProgress: { processedDocuments: '0', pendingPlacements: '1' },
  });
  const lifecyclePath = `${w.privatePath(root.documentId)}/lifecycle`;
  expect((await f.call('GET', lifecyclePath)).value.restoreProgress).toEqual(restore.value.restoreProgress);
  expect(JSON.stringify((await f.call('GET', lifecyclePath)).value)).not.toContain('Child');
  expect((await f.call('GET', w.privatePath(child.documentId))).status).toBe(404);
  expect(
    (
      await f.call('POST', `/v1/knowledge/documents/${child.documentId}/revisions:revise`, {
        ...body('Blocked during restore'),
        expectedHeadRevisionId: child.revisionId,
      })
    ).status,
  ).toBe(404);
  const moveChildOut = await f.call(
    'POST',
    `/v1/knowledge/notebooks/${w.notebook.notebookId}/placements/${child.placementId}:move`,
    {
      expectedStructureRevisionId: w.structure(),
      destinationParentPlacementId: null,
      beforePlacementId: null,
    },
  );
  expect(moveChildOut.status).toBe(404);
  const moveUnrelatedIn = await f.call(
    'POST',
    `/v1/knowledge/notebooks/${w.notebook.notebookId}/placements/${unrelated.placementId}:move`,
    {
      expectedStructureRevisionId: w.structure(),
      destinationParentPlacementId: root.placementId,
      beforePlacementId: null,
    },
  );
  expect(moveUnrelatedIn.status).toBe(404);

  // Unrelated structure work proceeds while the hidden subtree is frozen.
  const another = await w.create('Another unrelated branch');
  expect((await f.call('GET', w.privatePath(another.documentId))).status).toBe(200);
  const operation = await f.pool.query<{ operation_id: string }>(
    `SELECT operation_id FROM content.knowledge_lifecycle_restore
     WHERE route=$1 AND root_document_id=$2 AND state='running'`,
    [routeOf(root.documentId), root.documentId],
  );
  const operationId = operation.rows[0]!.operation_id;

  // Each call is a fresh worker invocation. The committed cursor, not process memory, resumes the walk.
  const firstPage = await advanceKnowledgeLifecycleRestorePage(f.pool, f.system.access, operationId, () => new Date());
  expect(firstPage).toMatchObject({ state: 'running', complete: false, processedDocuments: '1' });
  expect((await f.call('GET', w.privatePath(root.documentId))).status).toBe(404);
  const secondPage = await advanceKnowledgeLifecycleRestorePage(f.pool, f.system.access, operationId, () => new Date());
  expect(secondPage).toMatchObject({ state: 'complete', complete: true, pendingPlacements: '0' });

  expect((await f.call('GET', w.privatePath(root.documentId))).status).toBe(200);
  const restoredChild = (await f.call('GET', w.privatePath(child.documentId))).value.document;
  expect(restoredChild.publicationId).toBeNull();
  expect((await f.call('GET', w.privatePath(nested.documentId))).status).toBe(404);
  expect((await f.call('GET', w.privatePath(nestedChild.documentId))).status).toBe(404);
  expect((await f.call('GET', w.privatePath(another.documentId))).status).toBe(200);

  // A new restore episode cannot inherit completed workflow IDs or native page receipts.
  const activeLifecycle = await f.call('GET', lifecyclePath);
  const trashedAgain = await f.call(
    'POST',
    `/v1/knowledge/documents/${root.documentId}:trash`,
    w.input(activeLifecycle.value.generation),
  );
  expect(trashedAgain.status, JSON.stringify(trashedAgain.value)).toBe(200);
  const restoredAgain = await f.call(
    'POST',
    `/v1/knowledge/documents/${root.documentId}:restore`,
    w.input(trashedAgain.value.generation),
  );
  expect(restoredAgain.value).toMatchObject({ complete: false, reason: 'restoring', state: 'trashed' });
  const replacement = await f.pool.query<{ operation_id: string; page_number: string }>(
    `SELECT operation_id,page_number::text FROM content.knowledge_lifecycle_restore
     WHERE route=$1 AND root_document_id=$2 AND state='running'`,
    [routeOf(root.documentId), root.documentId],
  );
  const replacementId = replacement.rows[0]!.operation_id;
  expect(replacementId).not.toBe(operationId);
  expect(replacement.rows[0]!.page_number).toBe('0');
  expect(
    await advanceKnowledgeLifecycleRestorePage(f.pool, f.system.access, operationId, () => new Date()),
  ).toMatchObject({
    state: 'missing',
    complete: true,
  });
  expect((await f.call('GET', w.privatePath(root.documentId))).status).toBe(404);
  const replacementFirst = await advanceKnowledgeLifecycleRestorePage(
    f.pool,
    f.system.access,
    replacementId,
    () => new Date(),
  );
  expect(replacementFirst).toMatchObject({
    state: 'running',
    complete: false,
    processedDocuments: '1',
    pageNumber: '1',
  });
  const replacementLast = await advanceKnowledgeLifecycleRestorePage(
    f.pool,
    f.system.access,
    replacementId,
    () => new Date(),
  );
  expect(replacementLast).toMatchObject({ state: 'complete', complete: true });
  expect((await f.call('GET', w.privatePath(root.documentId))).status).toBe(200);
  expect((await f.call('GET', w.privatePath(child.documentId))).status).toBe(200);
  expect((await f.call('GET', w.privatePath(nested.documentId))).status).toBe(404);
  expect(
    (await f.call('GET', `/v1/knowledge/documents/${child.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(404);

  // A delayed old selection cannot pass the child's advanced lifecycle generation.
  await f.pool.query(
    `UPDATE content.knowledge_document SET current_publication_id=$3 WHERE route=$1 AND document_id=$2`,
    [routeOf(child.documentId), child.documentId, childPublication.publicationId],
  );
  expect(
    (await f.call('GET', `/v1/knowledge/documents/${child.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(404);
});

test('retention, purge start and completed purge deny recovery and old receipts; competing generations have one winner', async () => {
  const w = await workspace();
  const note = await w.create('Recoverable');
  const trashPath = `/v1/knowledge/documents/${note.documentId}:trash`;
  const restorePath = `/v1/knowledge/documents/${note.documentId}:restore`;
  const competing = await Promise.all([
    f.call('POST', trashPath, w.input('0'), { key: 'knowledge-race-a' }),
    f.call('POST', trashPath, w.input('0'), { key: 'knowledge-race-b' }),
  ]);
  expect(competing.map((r) => r.status).sort()).toEqual([200, 412]);
  const winningKey = competing[0]!.status === 200 ? 'knowledge-race-a' : 'knowledge-race-b';
  await f.pool.query("UPDATE core.trash_item SET cleared_at=now() WHERE kind='knowledge_document' AND resource_id=$1", [
    note.documentId,
  ]);
  for (const fault of [
    'legal_hold=true',
    'deleted_at=clock_timestamp(),purge_started_at=clock_timestamp()',
    'purge_started_at=NULL,purge_completed=true',
  ]) {
    if (fault !== 'legal_hold=true')
      await f.pool.query(
        "UPDATE core.trash_item SET cleared_at=NULL WHERE kind='knowledge_document' AND resource_id=$1",
        [note.documentId],
      );
    await setLifecycle(note.documentId, fault);
    expect((await f.call('POST', restorePath, w.input('1'))).status).toBe(404);
    expect((await f.call('POST', trashPath, w.input('0'), { key: winningKey })).status).toBe(404);
    expect((await f.call('GET', `${w.privatePath(note.documentId)}/lifecycle`)).status).toBe(404);
  }
});
