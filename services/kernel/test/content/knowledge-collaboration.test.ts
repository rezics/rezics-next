import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { pageKnowledgeCollaboratorLocators } from '../../src/content/knowledge-collaborator-locator.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { installRealmMember } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);

let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;
const platformAdmitted = new Set<string>();
beforeAll(async () => {
  fixture = await postPublicationFixture();
});
afterAll(async () => {
  await fixture?.close();
});

function documentInput(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', language: 'en', subjectIds: [] };
}

function content(canonicalBytes: string) {
  const document = JSON.parse(Buffer.from(canonicalBytes, 'base64').toString('utf8')) as DocumentSnapshot;
  return documentText(document);
}

async function request(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  bearer: string | null,
  status: number,
  body?: unknown,
  key = crypto.randomUUID(),
) {
  const response = await fixture.system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(method === 'GET' ? {} : { [IDEMPOTENCY_HEADER]: JSON.stringify(key) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  expect(response.status, `${method} ${path}\n${text}`).toBe(status);
  return { body: text ? JSON.parse(text) : null, headers: response.headers };
}

async function platformGrantor() {
  const system = fixture.system;
  const clientId = `knowledge_collaboration_${crypto.randomUUID()}`;
  const scopes = ['access:grant', 'gate:any', 'gate:knowledge_collaboration'];
  await system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes });
  const operator = await system.auth.issue({ accountId: nativeOperator(system).actor.accountId, clientId, scopes });
  return async (accountId: string) => {
    if (platformAdmitted.has(accountId)) return;
    await request('POST', '/v1/grants', operator.bearer, 201, {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: ['gate:knowledge_collaboration'],
      valid: '(,)',
    });
    platformAdmitted.add(accountId);
  };
}

test('notebook roles permit two accounts to compare and retry a stale save, then deny revoked reads and receipt replays', async () => {
  const owner = fixture.author;
  const collaborator = fixture.system.actors.other;
  const collaboratorId = collaborator.actor.accountId;
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Shared research notes' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Private notebook',
  });
  const note = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...documentInput('Selected public note'),
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  await fixture.selectKnowledgePublication(notebook.notebookId, note.documentId, {
    expectedHeadRevisionId: note.revisionId,
    expectedPublicationId: null,
    revisionId: note.revisionId,
  });
  const publicPath = `/v1/knowledge/documents/${note.documentId}`;
  const publicBefore = await request('GET', publicPath, null, 200);
  expect(content(publicBefore.body.document.canonicalBytes)).toBe('Selected public note');
  expect(publicBefore.body.document).not.toHaveProperty('notebookId');

  const collaboration = `/v1/knowledge/notebooks/${notebook.notebookId}/collaboration`;
  const document = `${collaboration}/documents/${note.documentId}`;
  const metadata = `/v1/accounts/${owner.actor.accountId}/knowledge/notebooks/${notebook.notebookId}`;
  const collaborators = `${metadata}/collaborators`;
  const grant = `${collaborators}/${collaboratorId}`;

  for (const bearer of [null, owner.bearer, collaborator.bearer]) {
    expect((await request('GET', collaboration, bearer, 403)).body.code).toBe('platform_closed');
  }
  const privateNotebook = (await request('GET', metadata, owner.bearer, 200)).body;
  expect(privateNotebook.unshared).toBe(true);
  const admit = await platformGrantor();
  await admit(owner.actor.accountId);
  const pilotOwner = (await request('GET', collaboration, owner.bearer, 200)).body;
  expect(pilotOwner.role).toBe('owner');
  expect(pilotOwner).not.toHaveProperty('unshared');
  expect((await request('GET', collaborators, owner.bearer, 200)).body).toMatchObject({ collaborators: [] });

  const reader = { accountId: collaboratorId, role: 'reader' };
  expect((await request('PUT', grant, owner.bearer, 200, { role: 'reader' })).body).toEqual(reader);
  expect((await request('GET', metadata, owner.bearer, 200)).body).toEqual({ ...privateNotebook, unshared: false });
  expect((await request('GET', collaborators, owner.bearer, 200)).body).toMatchObject({ collaborators: [reader] });
  expect((await request('GET', collaboration, collaborator.bearer, 403)).body.code).toBe('platform_closed');
  await admit(collaboratorId);
  const joined = await request('GET', collaboration, collaborator.bearer, 200);
  expect(joined.body.role).toBe('reader');
  expect(joined.body).not.toHaveProperty('unshared');
  await request('GET', metadata, collaborator.bearer, 404);
  expect(joined.headers.get('cache-control')).toBe('private, no-store');
  const outline = await request('GET', `${collaboration}/outline`, collaborator.bearer, 200);
  expect(outline.body.placements).toMatchObject([{ documentId: note.documentId, title: 'Selected public note' }]);

  const original = await request('GET', document, collaborator.bearer, 200);
  expect(original.body.document.revisionId).toBe(note.revisionId);
  expect(content(original.body.document.canonicalBytes)).toBe('Selected public note');
  await request(
    'GET',
    `/v1/accounts/${owner.actor.accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${note.documentId}`,
    collaborator.bearer,
    404,
  );
  const proposedEdit = { ...documentInput('Collaborator private draft'), expectedHeadRevisionId: note.revisionId };
  expect((await request('PATCH', document, collaborator.bearer, 403, proposedEdit)).body.code).toBe('forbidden');

  expect((await request('PUT', grant, owner.bearer, 200, { role: 'editor' })).body).toEqual({
    accountId: collaboratorId,
    role: 'editor',
  });
  expect((await request('GET', collaboration, collaborator.bearer, 200)).body.role).toBe('editor');
  await request('GET', collaborators, collaborator.bearer, 404);
  await request('PUT', grant, collaborator.bearer, 404, { role: 'editor' });
  const selection = {
    expectedHeadRevisionId: note.revisionId,
    expectedPublicationId: original.body.document.publicationId,
    revisionId: null,
  };
  await request('POST', `${publicPath}/publication:select`, collaborator.bearer, 404, selection);

  const ownerSave = await request('PATCH', document, owner.bearer, 200, {
    ...documentInput('Owner private revision'),
    expectedHeadRevisionId: note.revisionId,
  });
  const conflict = await request('PATCH', document, collaborator.bearer, 412, proposedEdit);
  expect(conflict.body.code).toBe('precondition_failed');
  const current = await request('GET', document, collaborator.bearer, 200);
  expect(current.body.document.revisionId).toBe(ownerSave.body.revisionId);

  const comparePath = `${document}/compare?${new URLSearchParams({
    leftRevisionId: note.revisionId,
    rightRevisionId: current.body.document.revisionId,
  })}`;
  const clientId = `knowledge_revise_only_${crypto.randomUUID()}`;
  const scopes = ['knowledge_notebook:revise', 'subject:read'];
  await fixture.system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes });
  const reviseOnly = await fixture.system.auth.issue({ accountId: collaboratorId, clientId, scopes });
  expect((await request('GET', comparePath, reviseOnly.bearer, 403)).body.code).toBe('platform_closed');
  expect((await request('PATCH', document, reviseOnly.bearer, 403, proposedEdit)).body.code).toBe('platform_closed');

  const compare = await request('GET', comparePath, collaborator.bearer, 200);
  expect(compare.body.left.revisionId).toBe(note.revisionId);
  expect(content(compare.body.left.canonicalBytes)).toBe('Selected public note');
  expect(compare.body.right.revisionId).toBe(ownerSave.body.revisionId);
  expect(content(compare.body.right.canonicalBytes)).toBe('Owner private revision');

  const retry = { ...proposedEdit, expectedHeadRevisionId: current.body.document.revisionId };
  const retryKey = crypto.randomUUID();
  const saved = await request('PATCH', document, collaborator.bearer, 200, retry, retryKey);
  const replay = await request('PATCH', document, collaborator.bearer, 200, retry, retryKey);
  expect(replay.body).toEqual(saved.body);

  const history = `/v1/accounts/${owner.actor.accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${note.documentId}/history`;
  await request('GET', history, collaborator.bearer, 404);
  const summaries = await request('GET', history, owner.bearer, 200);
  expect(summaries.body.revisions).toMatchObject([
    { revisionId: saved.body.revisionId, savedBy: 'collaborator' },
    { revisionId: ownerSave.body.revisionId, savedBy: 'owner' },
    { revisionId: note.revisionId, savedBy: 'owner' },
  ]);
  expect(JSON.stringify(summaries.body)).not.toContain(collaboratorId);

  const route = routeOf(note.documentId)!;
  const locator = { route, documentId: note.documentId, revisionId: saved.body.revisionId };
  const pool = fixture.system.database.pool;
  const { rows: basis } = await pool.query(
    `SELECT private_basis_known AS known, private_basis_document_id AS "documentId",
            private_basis_revision_id AS "revisionId"
       FROM content.knowledge_revision WHERE route=$1 AND document_id=$2 AND revision_id=$3`,
    [route, note.documentId, saved.body.revisionId],
  );
  expect(basis).toEqual([{ known: true, documentId: note.documentId, revisionId: ownerSave.body.revisionId }]);
  const located = await pageKnowledgeCollaboratorLocators(pool, collaboratorId, partitionOf(route), null);
  expect(located.locators).toContainEqual(locator);

  const titles = `${collaboration}/outline?titlePrefix=collaborator`;
  expect((await request('GET', titles, collaborator.bearer, 200)).body.placements).toMatchObject([
    { documentId: note.documentId, title: 'Collaborator private draft', ancestors: [] },
  ]);
  const revoked = await request('DELETE', grant, owner.bearer, 200);
  expect(revoked.body).toEqual({ accountId: collaboratorId, role: null });
  expect((await request('GET', metadata, owner.bearer, 200)).body).toEqual(privateNotebook);
  expect((await request('GET', collaborators, owner.bearer, 200)).body).toMatchObject({ collaborators: [] });
  for (const deniedPath of [collaboration, `${collaboration}/outline`, titles, document, comparePath]) {
    const denied = await request('GET', deniedPath, collaborator.bearer, 404);
    expect(denied.body.code).toBe('not_found');
  }
  expect((await request('PATCH', document, collaborator.bearer, 404, retry, retryKey)).body.code).toBe('not_found');
  const ownerRead = await request('GET', document, owner.bearer, 200);
  expect(ownerRead.body.document.revisionId).toBe(saved.body.revisionId);
  expect(content(ownerRead.body.document.canonicalBytes)).toBe('Collaborator private draft');
  const publicAfter = await request('GET', publicPath, null, 200);
  expect(publicAfter.body).toEqual(publicBefore.body);
  await request('GET', `${publicPath}?revisionId=${saved.body.revisionId}`, null, 404);
});

test('Realm-backed notebook permission follows current Realm membership while the notebook grant remains installed', async () => {
  const owner = fixture.author;
  const peer = fixture.system.actors.other;
  const peerId = peer.actor.accountId;
  const realmId = fixture.realm.realmId;
  const admit = await platformGrantor();
  await admit(owner.actor.accountId);
  await admit(peerId);

  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Realm notebook authorization' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Realm members’ notebook',
  });
  const note = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...documentInput('For current Realm members'),
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  const collaboration = `/v1/knowledge/notebooks/${notebook.notebookId}/collaboration`;
  const document = `${collaboration}/documents/${note.documentId}`;
  const metadata = `/v1/accounts/${owner.actor.accountId}/knowledge/notebooks/${notebook.notebookId}`;
  const collaborators = `${metadata}/collaborators`;
  const grant = `${collaborators}/realms/${realmId}`;
  const reader = { realmId, role: 'reader' };
  expect((await request('PUT', grant, owner.bearer, 200, { role: 'reader' })).body).toEqual(reader);
  await request('GET', document, peer.bearer, 404);
  // The Realm grant alone changes the audience, even before this reader joins.
  expect((await request('GET', metadata, owner.bearer, 200)).body.unshared).toBe(false);
  const documents = `/v1/knowledge/notebooks/${notebook.notebookId}/documents`;
  const privateNote = {
    ...documentInput('Personal notes'),
    expectedStructureRevisionId: note.structureRevisionId,
    parentPlacementId: null,
    requireUnshared: true,
  };
  const privateKey = crypto.randomUUID();
  const refused = await request('POST', documents, owner.bearer, 412, privateNote, privateKey);
  expect(refused.body.reason).toBe('notebook_shared');

  await installRealmMember(fixture.pool, realmId, peerId);
  expect((await request('GET', collaboration, peer.bearer, 200)).body.role).toBe('reader');
  expect(content((await request('GET', document, peer.bearer, 200)).body.document.canonicalBytes)).toBe(
    'For current Realm members',
  );
  const draft = { ...documentInput('A Realm member edited this draft'), expectedHeadRevisionId: note.revisionId };
  await request('PATCH', document, peer.bearer, 403, draft);
  expect((await request('PUT', grant, owner.bearer, 200, { role: 'editor' })).body.role).toBe('editor');
  const saveKey = crypto.randomUUID();
  const saved = await request('PATCH', document, peer.bearer, 200, draft, saveKey);
  expect(saved.body.revisionId).not.toBe(note.revisionId);

  // Keep the native grant and account inverse. Authorization must check the actual membership interval.
  const ended = await fixture.pool.query(
    `UPDATE community.realm_member SET valid=tstzrange(lower(valid),clock_timestamp(),'[)')
     WHERE route=$1 AND realm_id=$2 AND account_id=$3 AND role='member' AND upper_inf(valid)`,
    [routeOf(realmId), realmId, peerId],
  );
  expect(ended.rowCount).toBe(1);
  const list = await request('GET', collaborators, owner.bearer, 200);
  expect(list.body).toMatchObject({ collaborators: [], realms: [{ realmId, role: 'editor' }] });
  await request('GET', document, peer.bearer, 404);
  await request('PATCH', document, peer.bearer, 404, draft, saveKey);
  expect((await request('DELETE', grant, owner.bearer, 200)).body).toEqual({ realmId, role: null });
  expect((await request('GET', collaborators, owner.bearer, 200)).body.realms).toEqual([]);
  await request('POST', documents, owner.bearer, 201, privateNote, privateKey);
});

test('a grant between receipt lookup and insertion blocks a private note but preserves an earlier receipt', async () => {
  const owner = fixture.author;
  const peer = fixture.system.actors.other;
  const admit = await platformGrantor();
  await admit(owner.actor.accountId);
  await admit(peer.actor.accountId);
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Study notes' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Course notes' });
  const base = `/knowledge/notebooks/${notebook.notebookId}`;
  const documents = `/v1${base}/documents`;
  const grant = `/v1/accounts/${owner.actor.accountId}${base}/collaborators/${peer.actor.accountId}`;
  const first = {
    ...documentInput('First idea'),
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  };
  const guarded = { ...first, requireUnshared: true };
  const key = crypto.randomUUID();
  // A separate Kernel pool has its own local command gate, as on another writer.
  const otherPool = new Pool({ ...fixture.pool.options, max: 4 });
  const trace = observeSql(fixture.pool);
  try {
    const kernel = fixture.system.createKernelForPool(otherPool);
    const saved = await request('POST', documents, owner.bearer, 201, guarded, key);
    const lock = trace.records.find(
      ({ statement }) => statement.includes('FROM content.knowledge_notebook') && statement.includes('FOR UPDATE'),
    );
    if (!lock) throw new Error('Missing notebook lock');
    const revise = `/v1/knowledge/documents/${saved.body.documentId}/revisions:revise`;
    const metadata = await request('GET', `/v1/accounts/${owner.actor.accountId}${base}`, owner.bearer, 200);
    const unsharedDestination = {
      notebookId: notebook.notebookId,
      metadataRevisionId: metadata.body.metadataRevisionId,
      placementId: saved.body.placementId,
      structureRevisionId: saved.body.structureRevisionId,
    };
    const revision = {
      ...documentInput(first.title),
      body: fromPlainText('First idea with a passage'),
      expectedHeadRevisionId: saved.body.revisionId,
      unsharedDestination,
    };
    await request('POST', revise, owner.bearer, 412, {
      ...revision,
      unsharedDestination: { ...unsharedDestination, structureRevisionId: notebook.structureRevisionId },
    });
    const revisionKey = crypto.randomUUID();
    const revised = await request('POST', revise, owner.bearer, 200, revision, revisionKey);
    const next = {
      ...guarded,
      ...documentInput('Second idea'),
      expectedStructureRevisionId: saved.body.structureRevisionId,
    };
    // The first lock guards receipt preflight. Stop the new transaction with its older snapshot.
    const barrier = trace.hold({ statement: lock.statement, occurrence: 2 }, 'before');
    const pending = fixture.call('POST', documents, next);
    try {
      await Promise.race([
        barrier.entered,
        pending.then(() => {
          throw new Error('Save skipped the destination lock');
        }),
      ]);
      expect((await fixture.call('PUT', grant, { role: 'editor' }, { kernel })).status).toBe(200);
    } finally {
      barrier.release();
    }
    expect(await pending).toMatchObject({
      status: 412,
      value: { code: 'precondition_failed', reason: 'notebook_shared', effect_status: 'not_applied' },
    });
    // A later grant cannot erase the first receipt or admit a new guarded revision.
    expect((await request('POST', revise, owner.bearer, 200, revision, revisionKey)).body).toEqual(revised.body);
    const subsequent = { ...revision, expectedHeadRevisionId: revised.body.revisionId };
    const blocked = await request('POST', revise, owner.bearer, 412, subsequent);
    expect(blocked.body).toMatchObject({ reason: 'notebook_shared', effect_status: 'not_applied' });
    await request('PATCH', `/v1${base}/collaboration/documents/${saved.body.documentId}`, peer.bearer, 400, subsequent);
    await request('POST', revise, owner.bearer, 200, {
      ...documentInput(first.title),
      expectedHeadRevisionId: revised.body.revisionId,
    });
    const outline = await request('GET', `/v1${base}/collaboration/outline`, peer.bearer, 200);
    expect(outline.body).toMatchObject({
      structureRevisionId: saved.body.structureRevisionId,
      placements: [{ documentId: saved.body.documentId, title: first.title }],
      next: null,
    });
    expect((await request('POST', documents, owner.bearer, 201, guarded, key)).body).toEqual(saved.body);
    expect((await request('POST', documents, owner.bearer, 422, first, key)).body.code).toBe('idempotency_conflict');
    await request('POST', documents, owner.bearer, 400, { ...next, requireUnshared: false });
    // The denied insertion left the original structure revision available for ordinary shared writing.
    await request('POST', documents, owner.bearer, 201, {
      ...documentInput('Group exercise'),
      expectedStructureRevisionId: saved.body.structureRevisionId,
      parentPlacementId: null,
    });
  } finally {
    await trace.close();
    await otherPool.end();
  }
});
