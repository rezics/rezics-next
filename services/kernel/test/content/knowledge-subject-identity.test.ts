import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { validateContentDocument } from '../../src/content/document.ts';
import { withBoundedReadConnection } from '../../src/database/pool.ts';
import { accessCommandAuthorization } from '../../src/request/access.ts';
import { routeOf } from '../../src/route/route.ts';
import { identityEpochStore } from '../../src/semantic/identity-adapters/index.ts';
import { readReleasedIdentityMappingsInSnapshot } from '../../src/semantic/identity-adapters/identity-epoch-read.ts';
import { readIdentityEpochCutover } from '../../src/semantic/identity-epoch-bootstrap.ts';
import {
  identityJobPartition,
  type IdentityIntent,
  type IdentityMapping,
} from '../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { identityEpochWorkflowId } from '../../src/semantic/core/identity-epoch-sequence.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../../src/semantic/events.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { createSubjectIndex } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { readSearchConfig } from '../../src/search/config.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { digest, release } from '../semantic/support/identity-epoch.ts';
import { selectLinkedSubjectPages } from '../../src/content/knowledge-subject-window.ts';
import { reviewKnowledgeSelection } from './support/knowledge-publication.ts';
import { nativeOperator } from './support/native-system.ts';
import { openUserCasesSystem, startUserCasesWorker } from './support/user-cases-fixtures.ts';

test('private Knowledge attachments stay on their originals through published merge and unmerge', async () => {
  const system = await openUserCasesSystem();
  try {
    const { pool } = system.database;
    await bootstrapRelease(pool, release.release);
    const prefix = `knowledge-${randomUUID().replaceAll('-', '')}-`;
    const search = readSearchConfig({ ...process.env, KERNEL_SEARCH_PREFIX: prefix });
    if (!search) throw new Error('Knowledge identity requires the native Search producer');
    await createSubjectIndex(createOpenSearch(search.url), prefix, 1);
    const worker = await startUserCasesWorker(system, prefix);
    try {
      async function awaitWorker(condition: () => Promise<boolean>, stage: string) {
        const deadline = Date.now() + 120_000;
        while (worker.child.exitCode === null && Date.now() < deadline) {
          if (await condition()) return;
          await Bun.sleep(300);
        }
        throw new Error(`Native worker did not complete ${stage}: ${worker.diagnostics().slice(-8000)}`);
      }

      await awaitWorker(async () => (await readIdentityEpochCutover(pool)).state === 'ready', 'identity topology');
      const accountId = system.actors.author.actor.accountId;
      const owner = system.actors.author.bearer;
      const outsider = system.actors.other.bearer;
      const kernel = system.kernel;
      const call = async (method: 'GET' | 'POST', path: string, body?: unknown, bearer: string | null = owner) => {
        const response = await kernel.handle(
          new Request(`https://kernel.test${path}`, {
            method,
            headers: {
              ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
              ...(body === undefined
                ? {}
                : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(randomUUID()) }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        );
        return { status: response.status, value: await response.json() };
      };
      const create = async (path: string, input: unknown) => {
        const result = await call('POST', path, input);
        expect(result.status, JSON.stringify(result.value)).toBe(201);
        return result.value;
      };
      const { subject: survivorSubject } = await create('/v1/subjects', {
        type: 'schema:Person',
        labels: { en: 'Knowledge attachment survivor' },
      });
      const { subject: originalSubject } = await create('/v1/subjects', {
        type: 'schema:Person',
        labels: { en: 'Knowledge attachment original' },
      });
      const survivor: string = survivorSubject.id;
      const original: string = originalSubject.id;
      const inventory = `/v1/accounts/${accountId}/knowledge/notebooks`;
      const scope = (id: string, limit = 20) => `${inventory}?subjectId=${id}&limit=${limit}`;
      const first = await create('/v1/knowledge/notebooks', { subjectId: survivor, title: 'Survivor notes' });
      const second = await create('/v1/knowledge/notebooks', { subjectId: survivor, title: 'More survivor notes' });
      const third = await create('/v1/knowledge/notebooks', { subjectId: original, title: 'Original notes' });
      const document = await create(`/v1/knowledge/notebooks/${third.notebookId}/documents`, {
        title: 'Private manuscript',
        body: fromPlainText('Private original notes'),
        licence: 'MIT',
        subjectIds: [],
        expectedStructureRevisionId: third.structureRevisionId,
        parentPlacementId: null,
      });
      const linkedInput = {
        title: 'Scene in a different notebook',
        body: fromPlainText('Unpublished scene'),
        licence: 'MIT',
        subjectIds: [survivor],
      };
      const linked = await create(`/v1/knowledge/notebooks/${third.notebookId}/documents`, {
        ...linkedInput,
        expectedStructureRevisionId: document.structureRevisionId,
        parentPlacementId: document.placementId,
      });
      const attached = (id: string, limit = 20) => `${scope(id, limit)}&view=documents`;
      const linkedPage = {
        notebookId: third.notebookId,
        notebookTitle: 'Original notes',
        title: linkedInput.title,
        documentId: linked.documentId,
        placementId: linked.placementId,
        revisionId: linked.revisionId,
      };
      expect(await call('GET', attached(survivor))).toMatchObject({
        status: 200,
        value: { documents: [linkedPage], notebooks: [], next: null },
      });
      expect((await call('GET', attached(survivor), undefined, outsider)).status).toBe(404);
      const selectedBody = {
        body: fromPlainText('Selected public original notes'),
        licence: 'MIT',
        subjectIds: [original],
      };
      const selected = await create(`/v1/knowledge/notebooks/${third.notebookId}/documents`, {
        ...selectedBody,
        title: 'Selected original manuscript',
        expectedStructureRevisionId: linked.structureRevisionId,
        parentPlacementId: null,
      });
      const publicPath = `/v1/knowledge/documents/${selected.documentId}`;
      const reviewed = await reviewKnowledgeSelection(
        (path) => call('GET', path),
        { accountId, notebookId: third.notebookId, documentId: selected.documentId },
        { expectedHeadRevisionId: selected.revisionId, expectedPublicationId: null, revisionId: selected.revisionId },
      );
      const publication = await call('POST', `${publicPath}/publication:select`, reviewed);
      expect(publication.status, JSON.stringify(publication.value)).toBe(200);
      const unselected = await call('POST', `${publicPath}/revisions:revise`, {
        ...selectedBody,
        body: fromPlainText('Unselected replacement manuscript'),
        title: 'Unselected replacement',
        expectedHeadRevisionId: selected.revisionId,
      });
      expect(unselected.status, JSON.stringify(unselected.value)).toBe(200);
      const exactPath = `${publicPath}?revisionId=${selected.revisionId}`;
      const expectedPublicRevision = {
        revisionId: selected.revisionId,
        publicationId: publication.value.publicationId,
        canonicalBytes: Buffer.from(validateContentDocument(selectedBody).canonicalBytes).toString('base64'),
      };
      async function expectPublicSelection(phase: string, erased = false) {
        const expected = erased ? { ...expectedPublicRevision, authorId: null } : expectedPublicRevision;
        for (const path of [publicPath, exactPath]) {
          const read = await call('GET', path, undefined, null);
          expect(read.status, `${phase} ${path} ${JSON.stringify(read.value)}`).toBe(200);
          expect(read.value.document).toMatchObject(expected);
          expect(read.value.document).not.toHaveProperty('notebookId');
        }
        const privateRevision = await call(
          'GET',
          `${publicPath}?revisionId=${unselected.value.revisionId}`,
          undefined,
          null,
        );
        expect(privateRevision.status, phase).toBe(404);
      }
      await expectPublicSelection('before identity publication');
      const privatePath = `${inventory}/${third.notebookId}/documents/${document.documentId}`;
      const privateBefore = await call('GET', privatePath);
      expect(privateBefore.status).toBe(200);
      expect(privateBefore.value.document).toMatchObject({
        documentId: document.documentId,
        revisionId: document.revisionId,
      });

      const listed = async (id: string, limit?: number) => {
        const result = await call('GET', scope(id, limit));
        expect(result.status, JSON.stringify(result.value)).toBe(200);
        return result.value;
      };
      const expected = (notebookId: string, subjectId: string) => expect.objectContaining({ notebookId, subjectId });
      const own = [expected(first.notebookId, survivor), expected(second.notebookId, survivor)];
      const old = expected(third.notebookId, original);
      expect((await listed(survivor)).notebooks).toEqual(expect.arrayContaining(own));
      expect((await listed(original)).notebooks).toEqual([old]);
      const beforeMerge = (await listed(survivor, 1)).next;
      expect(beforeMerge).toEqual(expect.any(String));

      async function publish(intent: Extract<IdentityIntent, { kind: 'merge' | 'unmerge' }>) {
        const key = randomUUID();
        const deadline = Date.now() + 5_000;
        const actor = await system.access.authenticate(nativeOperator(system).bearer, { pool, deadline });
        if (actor.kind !== 'account')
          throw new Error('Native Subject identity needs the authenticated governance actor');
        const job = await identityEpochStore().prepareAdmission(
          pool,
          {
            principal: { kind: 'account' as const, id: actor.accountId },
            basis: { clientId: actor.clientId, requestedBy: actor.requestedBy },
            authorizationFor: () =>
              accessCommandAuthorization(
                system.access,
                actor,
                'subject:merge',
                { route: 0, id: GLOBAL_CONTEXT },
                { pool, deadline },
                () => new Error('Native Subject identity maintenance is forbidden'),
              ),
            deadline,
          },
          {
            intent,
            receipt: {
              kind: 'subject.merge',
              command: { actorAccountId: actor.accountId, kind: 'subject.merge', key, digest: digest(key) },
            },
          },
        );
        const subjects = [survivor, original];
        const terminals = intent.kind === 'merge' ? [survivor, survivor] : subjects;
        let lastMappings: readonly IdentityMapping[] = [];
        try {
          // Foreign group claims are released separately after the job home publishes.
          await awaitWorker(
            () =>
              withReadTransaction(pool, async (tx) => {
                if ((await identityEpochStore().readJob(tx, job))?.state !== 'published') return false;
                const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, subjects);
                lastMappings = mappings;
                if (mappings.length !== subjects.length) throw new Error('Incomplete published Subject mapping');
                let released = true;
                for (const [index, mapping] of mappings.entries()) {
                  if (
                    mapping.state === 'pending' &&
                    mapping.original === subjects[index] &&
                    mapping.job.jobId === job.jobId &&
                    mapping.job.epoch === job.epoch
                  ) {
                    released = false;
                    continue;
                  }
                  if (
                    mapping.state !== 'mapped' ||
                    mapping.original !== subjects[index] ||
                    mapping.terminal !== terminals[index] ||
                    mapping.epoch !== job.epoch
                  )
                    throw new Error('Unexpected published Subject mapping');
                }
                return released;
              }),
            `${intent.kind} publication and released Subject mappings`,
          );
        } catch (error) {
          // The fixture drops its database after stopping the worker. Read the
          // retained boundary once before teardown without fetching source bodies.
          const locator = { jobId: job.jobId, epoch: job.epoch.toString() };
          const workflows = [0, 1, 2, 3].map((segment) => identityEpochWorkflowId(locator, segment));
          const observed = await withBoundedReadConnection(pool, Date.now() + 3_000, (client) =>
            client.query(
              `WITH job_homes AS MATERIALIZED (
                 SELECT p.resource_home,p.prepared_transaction_id IS NOT NULL AS prepared,
                   p.acquired_transaction_id IS NOT NULL AS acquired,
                   r.transaction_id IS NOT NULL AS receiving_prepared
                 FROM semantic.identity_epoch_admission_plan p
                 LEFT JOIN semantic.identity_epoch_admission_receipt r
                   ON (r.partition_no,r.job_id)=(p.resource_home,p.job_id)
                   AND r.job_epoch=$5 AND r.stage='prepared'
                 WHERE p.partition_no=$1 AND p.job_id=$2 ORDER BY p.resource_home LIMIT 2
               )
               SELECT j.state,j.prearm_phase,
               (SELECT jsonb_build_object('epoch',c.epoch,'position',c.position::text,'event',e.type,
                   'checkpoint_epoch',ck.epoch,'checkpoint_position',ck.position::text,
                   'delivery',d.state,'effect',s.status,
                   'effects_queue',CASE WHEN s.status='ENQUEUED' AND s.queue_name='effects' THEN
                     jsonb_build_object('partition',s.queue_partition_key,'version',s.application_version,
                       'worker_limit',$6::int,'pending',(
                         SELECT coalesce(jsonb_agg(pending ORDER BY pending.started_at,pending.workflow),'[]'::jsonb)
                         FROM (
                           SELECT w.workflow_uuid AS workflow,w.queue_partition_key AS partition,
                             w.application_version AS version,w.executor_id AS executor,
                             w.started_at_epoch_ms AS started_at
                           FROM dbos.workflow_status w WHERE w.queue_name='effects' AND w.status='PENDING'
                           ORDER BY w.started_at_epoch_ms,w.workflow_uuid LIMIT ($6::int + 1)
                         ) pending
                       ))
                   END)
                FROM semantic.identity_epoch_native_commit c
                LEFT JOIN core.outbox e ON (e.partition_no,e.epoch,e.position)=(c.partition_no,c.epoch,c.position)
                  AND e.type=$4
                LEFT JOIN core.consumer_checkpoint ck ON ck.partition_no=c.partition_no AND ck.consumer='effects'
                LEFT JOIN core.history_event_consumer d
                  ON (d.partition_no,d.position,d.event_seq)=(e.partition_no,e.position,e.event_seq)
                  AND d.consumer='identity_epoch_admission'
                LEFT JOIN dbos.workflow_status s ON s.workflow_uuid=d.workflow_id
                WHERE (c.partition_no,c.transaction_id)=(j.partition_no,j.recorded_transaction_id)
                  AND c.purpose='admission' ORDER BY e.event_seq LIMIT 1) AS admission_dispatch,
               (SELECT jsonb_agg(h ORDER BY h.resource_home) FROM job_homes h) AS homes,
               (SELECT jsonb_agg(r ORDER BY r.resource_home,r.revision,r.phase) FROM (
                 SELECT h.resource_home,p.revision::text AS revision,p.state,
                   p.applied_transaction_id IS NOT NULL AS application_recorded,
                   CASE
                     WHEN p.after_key IS NULL THEN 'initial'
                     WHEN p.after_key IS JSON OBJECT THEN CASE
                       WHEN p.after_key::jsonb->>'phase'='original' THEN 'original-source'
                       WHEN p.after_key::jsonb->>'phase'='terminal' THEN 'terminal-source'
                       WHEN p.after_key::jsonb->'terminal'='true'::jsonb THEN 'terminal'
                       WHEN p.after_key::jsonb ? 'support' THEN 'source-directory'
                       WHEN p.after_key::jsonb ? 'copy' THEN 'copy'
                       ELSE 'unknown'
                     END
                     ELSE 'unknown'
                   END AS phase
                 FROM job_homes h
                 CROSS JOIN LATERAL (
                   SELECT revision,state,applied_transaction_id,after_key
                   FROM semantic.identity_epoch_receiving_search_progress
                   WHERE partition_no=h.resource_home AND job_id=j.job_id ORDER BY effect_key LIMIT 2
                 ) p
               ) r) AS reconciliation,
               (SELECT count(*)::int FROM semantic.identity_epoch_admission_source s
                WHERE s.partition_no=j.partition_no AND s.job_id=j.job_id) AS sources,
               (SELECT count(*)::int FROM semantic.identity_epoch_admission_validation v
                WHERE v.partition_no=j.partition_no AND v.job_id=j.job_id) AS validated_sources,
               (SELECT jsonb_agg(p ORDER BY p.generation) FROM (
                 SELECT d.generation,d.sequence::text AS frontier,d.exhausted,
                   d.sealed_transaction_id IS NOT NULL AS sealed,
                   page.sequence::text AS last_page,page.capture_id IS NOT NULL AS captured,
                   (SELECT array_agg(x.stage ORDER BY x.stage)
                    FROM semantic.identity_epoch_prearm_disposition x
                    WHERE x.partition_no=d.partition_no AND x.page_id=page.page_id) AS disposition
                 FROM semantic.identity_epoch_prearm_directory d
                 LEFT JOIN LATERAL (
                   SELECT p.sequence,p.page_id,p.capture_id FROM semantic.identity_epoch_prearm_page p
                   WHERE p.partition_no=d.partition_no AND p.job_id=d.job_id AND p.generation=d.generation
                   ORDER BY p.sequence DESC LIMIT 1
                 ) page ON true
                 WHERE d.partition_no=j.partition_no AND d.job_id=j.job_id ORDER BY d.generation LIMIT 2
               ) p) AS prearm,
               (SELECT jsonb_agg(w ORDER BY w.ordinal) FROM (
                 SELECT ids.ordinal,s.status,NULLIF(s.error,'') IS NOT NULL AS error_recorded,
                   (SELECT step.function_name FROM dbos.operation_outputs step
                    WHERE step.workflow_uuid=ids.workflow_uuid ORDER BY step.function_id DESC LIMIT 1) AS last_step,
                   (SELECT jsonb_build_object('step',step.function_name,'code',
                      substring(step.error FROM '"code"[[:space:]]*:[[:space:]]*"(identity_[a-z_]+)"'))
                    FROM dbos.operation_outputs step
                    WHERE step.workflow_uuid=ids.workflow_uuid AND NULLIF(step.error,'') IS NOT NULL
                    ORDER BY step.function_id LIMIT 1) AS first_error
                 FROM unnest($3::text[]) WITH ORDINALITY AS ids(workflow_uuid,ordinal)
                 LEFT JOIN dbos.workflow_status s USING (workflow_uuid)
               ) w) AS coordinator
               FROM semantic.identity_epoch_job j WHERE j.partition_no=$1 AND j.job_id=$2`,
              [
                identityJobPartition(job),
                job.jobId,
                workflows,
                IDENTITY_EPOCH_ADMITTED,
                locator.epoch,
                WORK_QUEUES.effects.workerConcurrency,
              ],
            ),
          ).then(
            ({ rows }) => rows[0] ?? null,
            () => 'unavailable',
          );
          const mappings = lastMappings.map((mapping, index) => {
            if (mapping.state === 'mapped')
              return {
                state: mapping.state,
                epoch: String(mapping.epoch),
                expectedOriginal: mapping.original === subjects[index],
                expectedTerminal: mapping.terminal === terminals[index],
              };
            if (mapping.state === 'pending')
              return {
                state: mapping.state,
                epoch: String(mapping.job.epoch),
                expectedJob: mapping.job.jobId === job.jobId,
              };
            if (mapping.state === 'unavailable') return { state: mapping.state, reason: mapping.reason };
            return { state: mapping.state };
          });
          console.info(
            'Knowledge retained identity admission',
            JSON.stringify({ intent: intent.kind, expectedEpoch: String(job.epoch), mappings, observed }),
          );
          throw error;
        }
        return job;
      }

      const merged = await publish({ kind: 'merge', survivor, redirected: original, release: release.digest });
      await expectPublicSelection('after merge publication');
      const page = (await call('GET', attached(survivor, 1))).value;
      expect(page.next).toEqual(expect.any(String));
      const afterPage = `${attached(survivor, 1)}&cursor=${encodeURIComponent(page.next)}`;
      const nextPage = (await call('GET', afterPage)).value;
      expect([...page.documents, ...nextPage.documents]).toEqual(
        expect.arrayContaining([
          linkedPage,
          expect.objectContaining({ documentId: selected.documentId, revisionId: unselected.value.revisionId }),
        ]),
      );
      expect(nextPage.next).toBeNull();
      expect((await call('GET', afterPage, undefined, outsider)).status).toBe(404);
      for (const id of [survivor, original]) {
        const { notebooks } = await listed(id);
        expect(notebooks).toHaveLength(3);
        expect(notebooks).toEqual(expect.arrayContaining([...own, old]));
      }
      expect(await call('GET', privatePath)).toEqual(privateBefore);
      expect((await call('GET', privatePath, undefined, outsider)).status).toBe(404);
      const continued = (cursor: string) => `${scope(survivor, 1)}&cursor=${encodeURIComponent(cursor)}`;
      expect(await call('GET', continued(beforeMerge))).toMatchObject({
        status: 409,
        value: { code: 'stale_cursor' },
      });
      const beforeUnmerge = (await listed(survivor, 1)).next;
      expect(beforeUnmerge).toEqual(expect.any(String));
      expect((await call('GET', continued(beforeUnmerge), undefined, outsider)).status).toBe(404);

      await publish({ kind: 'unmerge', original, undoJob: merged, verificationReceipt: null, release: release.digest });
      await expectPublicSelection('after unmerge publication');
      expect((await call('GET', afterPage)).status).toBe(409);
      expect((await call('GET', attached(survivor))).value.documents).toEqual([linkedPage]);
      const detached = await call('POST', `/v1/knowledge/documents/${linked.documentId}/revisions:revise`, {
        ...linkedInput,
        expectedHeadRevisionId: linked.revisionId,
        subjectIds: [],
      });
      expect(detached.status).toBe(200);
      expect((await call('GET', attached(survivor))).value.documents).toEqual([]);
      const reopened = await call('GET', `${inventory}/${third.notebookId}/documents/${linked.documentId}`);
      expect(reopened.value.document.placement.placementId).toBe(linked.placementId);
      expect(await call('GET', continued(beforeUnmerge))).toMatchObject({
        status: 409,
        value: { code: 'stale_cursor' },
      });
      const { notebooks } = await listed(survivor);
      expect(notebooks).toHaveLength(2);
      expect(notebooks).toEqual(expect.arrayContaining(own));
      expect((await listed(original)).notebooks).toEqual([old]);
      expect(await call('GET', privatePath)).toEqual(privateBefore);
      expect((await call('GET', privatePath, undefined, outsider)).status).toBe(404);

      const runtime = accountDeletionRuntime(system);
      const obligation = await deletePersona({ pool, auth: runtime.auth }, { accountId, bearer: owner });
      await awaitWorker(async () => {
        const status = await readErasureStatus(pool, accountId);
        return status?.at === obligation.at && status.participants.content?.outcome === 'erased';
      }, 'Knowledge account disposition after merge and unmerge');

      const route = routeOf(accountId)!;
      const notebooksAfterErasure = await pool.query(
        'SELECT notebook_id FROM content.knowledge_notebook WHERE route=$1 AND owner_account_id=$2',
        [route, accountId],
      );
      expect(notebooksAfterErasure.rowCount).toBe(0);
      const links = await pool.query(
        'SELECT 1 FROM content.knowledge_document_subject WHERE route=$1 AND owner_account_id=$2 LIMIT 1',
        [route, accountId],
      );
      expect(links.rowCount).toBe(0);
      const remainingRevisions = await pool.query(
        `SELECT document_id,revision_id,author_account_id FROM content.knowledge_revision
         WHERE route=$1 AND document_id=ANY($2::uuid[])`,
        [route, [document.documentId, selected.documentId]],
      );
      expect(remainingRevisions.rows).toEqual([
        { document_id: selected.documentId, revision_id: selected.revisionId, author_account_id: null },
      ]);
      await expectPublicSelection('after content erasure acknowledgement', true);
      expect(await call('GET', privatePath)).toMatchObject({ status: 401, value: { code: 'invalid_credentials' } });
      expect((await call('GET', privatePath, undefined, outsider)).status).toBe(404);
    } finally {
      await worker.stop();
    }
  } finally {
    await system.close();
  }
}, 600_000);

test('a linked page belongs only to the first readable original across directory windows', async () => {
  const id = (index: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(index).padStart(12, '0');
  // The first window has the terminal followed by aliases 1 through 15.
  const terminal = id(99);
  const duplicateTerminal = { subject_ids: [id(16), terminal] };
  const duplicateAlias = { subject_ids: [id(16), id(15)] };
  const deniedEarlier = { subject_ids: [id(16), id(4)] };
  const unrelated = { subject_ids: [id(2), id(16)] };
  const later = { subject_ids: [id(16), id(17)] };
  const earlier = [duplicateTerminal, duplicateAlias];
  const first = await selectLinkedSubjectPages(earlier, terminal, undefined, async () => {
    throw new Error('The first window has no earlier attachments');
  });
  const next = await selectLinkedSubjectPages(
    [...earlier, deniedEarlier, unrelated, later],
    terminal,
    id(15),
    async (ids) => {
      expect(ids).toEqual([id(15), id(4), id(2)]);
      return new Set([id(15)]);
    },
  );
  expect([...first.rows, ...next.rows]).toEqual([...earlier, deniedEarlier, unrelated, later]);
  expect(next.examined).toBe(5);
});

test('a duplicate-only prefix advances without consuming the first head beyond the check budget', async () => {
  const terminal = 'z';
  const rows = [
    { subject_ids: ['x', ...Array.from({ length: 63 }, (_, i) => String(i))] },
    { subject_ids: ['x', 'a', 'b'] },
  ];
  const first = await selectLinkedSubjectPages(rows, terminal, 'w', async (ids) => {
    expect(ids).toHaveLength(63);
    return new Set(['1']);
  });
  expect(first).toEqual({ examined: 1, rows: [] });
  const next = await selectLinkedSubjectPages(rows.slice(first.examined), terminal, 'w', async () => new Set<string>());
  expect(next).toEqual({ examined: 1, rows: [rows[1]] });
});
