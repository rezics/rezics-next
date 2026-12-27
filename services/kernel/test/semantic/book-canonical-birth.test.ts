import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import initializeResource from '../../src/access/resource-initialization.sql';
import initializeSubjectBirth from '../../src/access/resource-initialization-subject-birth.sql';
import { composeBirthCanonicalCoverage } from '../../src/composition/rating.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { jsonParameter } from '../../src/database/json.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { revisionResource } from '../../src/semantic/authorship.ts';
import { GLOBAL_CONTEXT, bootstrapRelease } from '../../src/semantic/definitions.ts';
import { LINKS_CHANGED, SUBJECT_PAGE_DEPENDENCIES_CHANGED } from '../../src/semantic/events.ts';
import countSubject from '../../src/semantic/change-partition-subject-count.sql';
import openBookPage from '../../src/semantic/initial-book-page-inputs.sql';
import readDateHead from '../../src/semantic/link-date-head.sql';
import readDatePoints from '../../src/semantic/link-date-points.sql';
import readEndpoints from '../../src/semantic/link-endpoints.sql';
import { endpointInput } from '../../src/semantic/link-endpoints.ts';
import readMergeHead from '../../src/semantic/merges-read-latest-revision.sql';
import readHolder from '../../src/semantic/read-holder-facts.sql';
import { pageSemanticRecordSourceSets } from '../../src/semantic/record-source-set.ts';
import readTargets from '../../src/semantic/read-related-identities.sql';
import readIdentity from '../../src/semantic/read-subject-identity.sql';
import sealSource from '../../src/semantic/record-source-set-seal.sql';
import { slotId } from '../../src/semantic/slots.ts';
import initializePoint from '../../src/semantic/subject-page-publication-initialize.sql';
import readPageSources from '../../src/semantic/subject-page-publication-read-source.sql';
import initializeComponents from '../../src/semantic/subject-page-publication-initial-components.sql';
import insertChange from '../../src/semantic/subject-page-publication-change.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { createRealAccess } from './real-access.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const birthGrantSql = initializeSubjectBirth['~standard'].query.text;
const resourceGrantSql = initializeResource['~standard'].query.text;

test('authored Book birth confirms one native name and captures its full erasure inventory without a Subject update', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { pool, admin } = fixture.database;
  const orderedPool = createPool(fixture.database.url, { pipeline: true });
  try {
    await bootstrapRelease(pool, bundledRelease);
    const writer = newId(0x6b63);
    const routeKey = new Uint8Array(32).fill(73);
    const access = await createRealAccess(admin, { writer }, ['subject:create', 'subject:read', 'statement:propose'], {
      credentialClock: () => new Date(Date.now() - 1_000),
    });
    const options = {
      access: access.access,
      receiptKeys: testReceiptKeys(),
      routeKey,
      writeRate: access.writeRate,
    };
    const app = createKernel({ ...options, pool });
    composeBirthCanonicalCoverage(orderedPool);
    const orderedApp = createKernel({ ...options, pool: orderedPool });
    const global = { route: routeOf(GLOBAL_CONTEXT)!, id: GLOBAL_CONTEXT };
    await access.grant(global, 'writer', 'subject:create');
    await access.grant(global, 'writer', 'statement:propose');
    await admin.query(`
      CREATE TABLE public.book_birth_updates (subject_id uuid);
      CREATE FUNCTION public.observe_book_birth_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.book_birth_updates VALUES(NEW.subject_id); RETURN NULL; END $$;
      CREATE TRIGGER observe_book_birth_update AFTER UPDATE ON semantic.subject
      FOR EACH ROW EXECUTE FUNCTION public.observe_book_birth_update();
      CREATE TABLE public.book_birth_markers (subject_id uuid, stamp bigint);
      CREATE FUNCTION public.observe_book_birth_marker() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.book_birth_markers VALUES(NEW.subject_id,NEW.stamp); RETURN NULL; END $$;
      CREATE TRIGGER observe_book_birth_marker AFTER INSERT OR UPDATE ON semantic.collection_change
      FOR EACH ROW EXECUTE FUNCTION public.observe_book_birth_marker();
      CREATE TABLE public.book_birth_authority_writes (home_no integer);
      CREATE FUNCTION public.observe_book_birth_authority() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.book_birth_authority_writes VALUES(NEW.home_no); RETURN NULL; END $$;
      CREATE TRIGGER observe_book_birth_authority AFTER UPDATE ON core.publication_authority_epoch
      FOR EACH ROW EXECUTE FUNCTION public.observe_book_birth_authority();
      CREATE TABLE public.book_birth_source_batches (members integer);
      CREATE FUNCTION public.observe_book_birth_members() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.book_birth_source_batches SELECT count(*) FROM appended; RETURN NULL; END $$;
      CREATE TRIGGER observe_book_birth_members AFTER INSERT ON semantic.record_source_set_member
      REFERENCING NEW TABLE AS appended FOR EACH STATEMENT EXECUTE FUNCTION public.observe_book_birth_members();
      CREATE TABLE public.book_birth_partition_writes (home_no integer, canonical bigint, population bigint, visible bigint);
      CREATE FUNCTION public.observe_book_birth_partition() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO public.book_birth_partition_writes VALUES(
          NEW.partition_no, NEW.canonical_generation-coalesce(OLD.canonical_generation,0),
          NEW.canonical_count-coalesce(OLD.canonical_count,0),
          NEW.visible-coalesce(OLD.visible,0));
        RETURN NULL;
      END $$;
      CREATE TRIGGER observe_book_birth_partition AFTER INSERT OR UPDATE ON semantic.partition_subjects
      FOR EACH ROW EXECUTE FUNCTION public.observe_book_birth_partition();
      CREATE FUNCTION public.seed_book_birth_page() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.canonical_name IN ('一冊', 'Retained point') THEN
          INSERT INTO semantic.subject_page_publication(route, subject_id, generation, readiness)
          VALUES (NEW.route,NEW.subject_id,2,'ready');
        ELSIF NEW.canonical_name IN ('Retained dependency', 'Retained multi component') THEN
          INSERT INTO semantic.subject_page_component
            (route, subject_id, component_kind, component_key, generation, shown, evidence, last_change_position, source_version)
          VALUES (NEW.route,NEW.subject_id,'label','en',1,false,'missing',0,1);
          INSERT INTO semantic.subject_page_dependency
            (route, subject_id, owner_kind, owner_route, owner_key, component_key, source_version, present, event_id)
          VALUES (NEW.route,NEW.subject_id,'subject',NEW.route,NEW.subject_id::text,'label:en',1,true,'prior-dependency');
        END IF;
        RETURN NULL;
      END $$;
      CREATE TRIGGER seed_book_birth_page AFTER INSERT ON semantic.subject
      FOR EACH ROW EXECUTE FUNCTION public.seed_book_birth_page();
    `);
    const request = (
      method: string,
      path: string,
      body: unknown,
      key = crypto.randomUUID(),
      revision?: string,
      server = app,
    ) =>
      server.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          body: JSON.stringify(body),
          headers: {
            authorization: `Bearer ${access.bearer('writer')}`,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
            ...(revision && { 'if-match': revision }),
          },
        }),
      );
    const accepted = async (response: Response, code: number) => {
      expect(response.status, await response.clone().text()).toBe(code);
      return response.json();
    };

    const history = async (route: number, id: string) =>
      (
        await admin.query(
          `SELECT s.sealed, s.members,
                  count(*) FILTER (WHERE c.artifact_type='command-receipt/v1')::int AS receipts,
                  count(*) FILTER (WHERE c.artifact_type='outbox-event/v1')::int AS events,
                  bool_and(c.original_position IS NOT DISTINCT FROM r.position) AS exact_positions
           FROM semantic.subject b
           JOIN semantic.record_source_set s ON (s.partition_no,s.transaction_id)=(b.route/16,b.recorded_transaction_id)
           JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(s.partition_no,s.transaction_id)
           JOIN core.record_history_source_set_copy c
             ON (c.partition_no,c.original_transaction)=(r.partition_no,r.transaction_id)
            AND (c.source_partition,c.set_incarnation)=(s.partition_no,s.incarnation)
           WHERE (b.route,b.subject_id)=($1,$2)
           GROUP BY s.sealed,s.members`,
          [route, id],
        )
      ).rows;
    const cases = [
      { labels: { en: 'Initial label' }, erasureCount: 15 },
      { labels: { en: 'Retained point' }, erasureCount: 15, seed: 'generation' },
      { labels: { ja: '一冊' }, erasureCount: 15, seed: 'generation' },
      { labels: { en: 'Retained dependency' }, erasureCount: 15, seed: 'dependency' },
      { labels: { ja: '二冊', en: 'The first native name' }, erasureCount: 19 },
      { labels: { en: 'Several names', ja: '書名', fr: 'Titre', it: 'Titolo' }, erasureCount: 27 },
    ] as const;
    for (const scenario of cases) {
      const { labels, erasureCount } = scenario;
      const idempotency = crypto.randomUUID();
      const input = { type: 'schema:Book', labels };
      const seed = 'seed' in scenario ? scenario.seed : undefined;
      const labelCount = Object.keys(labels).length;
      const ordered = labelCount === 1 && 'en' in labels;
      const writerPool = ordered ? orderedPool : pool;
      const submit = () => request('POST', '/v1/subjects', input, idempotency, undefined, ordered ? orderedApp : app);
      const trace = observeSql(writerPool, true);
      const created = await submit().finally(() => trace.close());
      const body = await accepted(created, 201);
      const id = body.subject.id as string;
      const route = routeOf(id)!;
      const revision = revisionResource(id, 1);
      let settled = trace.records;
      if (ordered) {
        const plans = trace.records.map(({ preparedName }) => preparedName);
        expect(plans).toContain('core_open_subject_v1');
        expect(plans).toContain('semantic_initial_label_v1');
        expect(plans).toContain('core_book_fence_v1');
        expect(plans.some((name) => name?.startsWith('semantic_book_birth_canonical_'))).toBe(false);
        const first = plans.indexOf('core_open_subject_v1');
        const rollback = trace.records.findIndex(({ statement }, i) => i > first && statement === 'ROLLBACK');
        expect(rollback >= 0).toBe(seed !== undefined);
        if (rollback >= 0) {
          // A retained point or dependency needs the ordinary Page path after rollback.
          const attempted = trace.records.slice(first, rollback);
          expect(attempted.some(({ statement }) => statement === 'COMMIT')).toBe(false);
          settled = trace.records.slice(rollback + 1);
          expect(settled.some(({ preparedName }) => preparedName === 'core_open_subject_v1')).toBe(false);
        }
      }
      const submissions = settled.map(({ statement }) => statement);
      const nativeLabelSeal = labelCount === 1 && !seed;
      const scopedHistorySeal = nativeLabelSeal || labelCount > 1;
      expect(
        settled.filter(
          ({ statement, preparedName }) =>
            statement === birthGrantSql || preparedName === 'access_subject_birth_grants_v1',
        ),
      ).toHaveLength(1);
      expect(submissions.filter((statement) => statement === resourceGrantSql)).toHaveLength(0);
      expect(
        submissions.filter((statement) => statement.includes('FROM semantic.create_subject_and_revision(')),
      ).toHaveLength(1);
      expect(
        submissions.filter((statement) => statement.includes('INSERT INTO semantic.record_source_set(')),
      ).toHaveLength(0);
      expect(submissions.filter((statement) => statement.startsWith('INSERT INTO semantic.revision ('))).toHaveLength(
        0,
      );
      expect(
        settled.filter(
          ({ statement, preparedName }) =>
            preparedName !== 'core_open_subject_v1' && statement.includes('AS agent_verified'),
        ),
      ).toHaveLength(0);
      expect(
        submissions.filter(
          (statement) =>
            statement.includes('INSERT INTO semantic.erasure_source_commit') &&
            statement.includes("r.revision=1 AND r.kind='create'"),
        ),
      ).toHaveLength(1);
      expect(
        submissions.filter((statement) =>
          statement.includes("WHERE s.route = $1::integer AND s.subject_id = $2::uuid AND r.kind='create'"),
        ),
      ).toHaveLength(0);
      expect(
        submissions.filter((statement) =>
          statement.includes('WHERE s.route=$1 AND s.subject_id=$2 AND s.recorded_transaction_id=$3::uuid'),
        ),
      ).toHaveLength(0);
      const revisionDeclarationRead = 'WHERE r.route=$1 AND r.subject_id=$2 AND r.revision=$3';
      expect(submissions.filter((statement) => statement.includes(revisionDeclarationRead))).toHaveLength(0);
      expect(
        submissions.filter((statement) => statement.includes('SELECT semantic.write_initial_subject_label_body')),
      ).toHaveLength(labelCount === 1 ? 1 : 0);
      expect(
        submissions.filter((statement) => statement.includes('SELECT semantic.append_record_source_set')),
      ).toHaveLength(labelCount === 1 ? 0 : 1);
      expect(
        submissions.filter((statement) => statement.includes('SELECT semantic.seal_record_source_set')),
      ).toHaveLength(nativeLabelSeal ? 0 : 1);
      expect(
        submissions.filter(
          (statement) =>
            statement.includes('FROM semantic.record_source_set') && statement.includes('pg_current_xact_id()::text'),
        ),
      ).toEqual([
        expect.stringContaining(scopedHistorySeal ? 'INSERT INTO core.record_history_source_set' : 'AND sealed'),
      ]);
      const sourceSet = await admin.query(
        `SELECT s.sealed, s.members, array_agg(m.language ORDER BY m.language COLLATE "C") AS languages
         FROM semantic.subject subject
         JOIN semantic.record_source_set s ON (s.partition_no,s.transaction_id)
           =(subject.route/16,subject.recorded_transaction_id)
         JOIN semantic.record_source_set_member m USING(partition_no, transaction_id)
         WHERE (subject.route,subject.subject_id)=($1,$2) AND m.subject_id=subject.subject_id
           AND m.kind='terms' AND m.field='labels' AND m.source_revision=1
         GROUP BY s.sealed,s.members`,
        [route, id],
      );
      expect(sourceSet.rows).toEqual([{ sealed: true, members: labelCount, languages: Object.keys(labels).sort() }]);
      if (ordered)
        expect(await history(route, id)).toEqual([
          { sealed: true, members: 1, receipts: 1, events: seed === 'dependency' ? 2 : 1, exact_positions: true },
        ]);
      const initialGrants = await admin.query(
        `SELECT i.resource_type, i.creator_id,
                coalesce(i.ballot_role_transaction=b.recorded_transaction_id AND i.ballot_role_key IS NOT NULL
                         AND i.ballot_role_at=i.initialized_at AND NOT i.ballot_role_revoked, false) AS initial_ballot,
                (SELECT jsonb_agg(jsonb_build_array(g.subject_kind,g.subject_id,g.grant_role,
                           g.transaction_id=b.recorded_transaction_id AND lower(g.valid)=i.initialized_at))
                 FROM access.resource_role_grant g WHERE (g.route,g.resource_id)=(i.route,i.resource_id)) AS grants
         FROM semantic.subject b JOIN access.resource_initialization i ON i.route=b.route
         WHERE (b.route,b.subject_id)=($1,$2) AND i.resource_id IN ($2,$3)
         ORDER BY i.resource_type`,
        [route, id, revision.id],
      );
      expect(initialGrants.rows).toEqual([
        {
          resource_type: 'semantic.revision',
          creator_id: writer,
          initial_ballot: false,
          grants: [['identity', writer, 'semantic.revision.author', true]],
        },
        { resource_type: 'semantic.subject', creator_id: writer, initial_ballot: true, grants: null },
      ]);
      const publication = await admin.query(
        `SELECT p.generation::int, p.readiness, p.completed_position::int, p.change_position::int,
                p.evidence, p.witnesses, count(*)::int AS labels,
                bool_and(c.generation=p.generation AND c.shown AND c.digest=h.after_state->>'digest'
                  AND c.effective_at=h.effective_at AND h.effective_at=p.public_effective_at) AS exact_labels
         FROM semantic.subject_page_publication p
         JOIN semantic.subject_page_component c USING(route, subject_id)
         JOIN semantic.subject_page_change h USING(route, subject_id, component_kind, component_key)
         WHERE (p.route,p.subject_id)=($1,$2) AND c.component_kind='label'
         GROUP BY p.route,p.subject_id`,
        [route, id],
      );
      expect(publication.rows).toEqual([
        {
          generation: seed === 'generation' ? 2 : 1,
          readiness: 'ready',
          completed_position: labelCount,
          change_position: labelCount,
          evidence: 'known',
          witnesses: [],
          labels: labelCount,
          exact_labels: true,
        },
      ]);
      if (seed === 'dependency') {
        const { rows } = await admin.query(
          `SELECT d.present, o.data->'deltas'->0->'present' AS emitted, d.source_version::int
           FROM semantic.subject_page_dependency d
           JOIN core.outbox o ON o.partition_no=d.route/16 AND o.subject=d.subject_id::text AND o.type=$3
           WHERE (d.route,d.subject_id)=($1,$2)`,
          [route, id, SUBJECT_PAGE_DEPENDENCIES_CHANGED],
        );
        expect(rows).toEqual([{ present: false, emitted: false, source_version: 2 }]);
      }
      const state = () =>
        admin
          .query(
            `SELECT b.canonical_name AS name,b.current_revision,k.version::text AS kind_version,
            (SELECT jsonb_agg(o.type ORDER BY o.event_seq)
             FROM core.receipt r JOIN core.outbox o USING (partition_no,epoch,position)
             WHERE (r.partition_no,r.transaction_id,r.principal_id)=(b.route/16,b.recorded_transaction_id,$3)
               AND r.command_kind='subject.create') AS events,
            (SELECT count(*)::int FROM public.book_birth_updates u WHERE u.subject_id=b.subject_id) AS updates,
            (SELECT count(*)::int FROM public.book_birth_authority_writes w
             WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS authority_writes,
            (SELECT count(*)::int FROM public.book_birth_partition_writes w
             WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS partition_writes,
            (SELECT sum(w.canonical)::int FROM public.book_birth_partition_writes w
             WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS canonical_generation_delta,
            (SELECT sum(w.population)::int FROM public.book_birth_partition_writes w
             WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS canonical_count_delta,
            (SELECT sum(w.visible)::int FROM public.book_birth_partition_writes w
             WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS visible_delta,
            (SELECT a.epoch::text FROM core.publication_authority_epoch a WHERE a.home_no=b.route/16) AS authority_epoch,
            (SELECT 2*cardinality(p.images || p.continuation)-1 FROM semantic.erasure_original p
              WHERE (p.partition_no,p.transaction_id,p.account_id)=(b.route/16,b.recorded_transaction_id,$3)) AS locators,
            (SELECT count(*)::int FROM semantic.erasure_original p CROSS JOIN LATERAL semantic.original_role_records(p) r
              WHERE (p.partition_no,p.transaction_id,p.account_id)=(b.route/16,b.recorded_transaction_id,$3)
                AND r.native_present) AS sources,
            (SELECT count(*)::int FROM semantic.erasure_locator l
             WHERE (l.partition_no,l.source_transaction_id,l.account_id)=(b.route/16,b.recorded_transaction_id,$3)) AS eager
          FROM semantic.subject b JOIN semantic.kind_type_anchor_fence k USING(route,subject_id)
          WHERE (b.route,b.subject_id)=($1,$2)`,
            [route, id, writer],
          )
          .then(({ rows }) => rows[0]);
      const before = await state();
      expect(before).toEqual({
        name: 'en' in labels ? labels.en : labels.ja,
        events: ['com.rezics.subject.created.v1', ...(seed === 'dependency' ? [SUBJECT_PAGE_DEPENDENCIES_CHANGED] : [])],
        current_revision: 1,
        kind_version: String(2 + labelCount),
        updates: 0,
        authority_writes: 1,
        partition_writes: labelCount === 1 ? 1 : 2,
        canonical_generation_delta: 2 + 2 * labelCount,
        canonical_count_delta: 1,
        visible_delta: 1,
        authority_epoch: expect.stringMatching(/^[1-9][0-9]*$/),
        eager: 0,
        locators: erasureCount,
        sources: erasureCount,
      });
      const replayTrace = observeSql(writerPool, true);
      const replay = await submit().finally(() => replayTrace.close());
      expect(await accepted(replay, 201)).toEqual(body);
      if (ordered) {
        const plans = replayTrace.records.map(({ preparedName }) => preparedName);
        expect(plans).toContain('core_open_subject_v1');
        expect(plans).not.toContain('access_subject_birth_grants_v1');
        expect(plans).not.toContain('semantic_initial_label_v1');
        expect(plans).not.toContain('core_book_fence_v1');
      }
      expect(
        replayTrace.records.filter(({ statement }) => statement === birthGrantSql || statement === resourceGrantSql),
      ).toHaveLength(0);
      expect(await state()).toEqual(before);

      const editTrace = observeSql(pool);
      const edit = await request(
        'PATCH',
        `/v1/subjects/${id}/terms`,
        { labels: { en: 'Edited' } },
        crypto.randomUUID(),
        created.headers.get('etag')!,
      ).finally(() => editTrace.close());
      await accepted(edit, 200);
      expect(editTrace.records.filter(({ statement }) => statement.includes(revisionDeclarationRead))).toHaveLength(1);
      expect(editTrace.records.filter(({ statement }) => statement === resourceGrantSql)).toHaveLength(1);
      expect(editTrace.records.filter(({ statement }) => statement === birthGrantSql)).toHaveLength(0);
      const edited = await state();
      expect(edited.name).toBe('Edited');
      // A term's first replacement copies the original actor as well as
      // the new command's independently enrolled operator.
      const copied = await admin.query(
        `SELECT role FROM semantic.revision v JOIN semantic.erasure_source_role r
           ON (r.partition_no,r.transaction_id)=(v.route/16,v.recorded_transaction_id)
         WHERE (v.route,v.subject_id,v.revision,r.account_id)=($1,$2,2,$3) ORDER BY role`,
        [route, id, writer],
      );
      // Adding English to a Japanese-only Book replaces no earlier Fact.
      expect(copied.rows).toEqual([...('en' in labels ? [{ role: 'actor' }] : []), { role: 'operator' }]);
      expect(edited).toMatchObject({ current_revision: 2, updates: 1 });
      if (scenario === cases[0]) {
        await expect(
          admin.query('UPDATE semantic.subject SET current_revision=3 WHERE (route,subject_id)=($1,$2)', [route, id]),
        ).rejects.toMatchObject({ code: '23514', message: 'Missing Subject revision or mismatched release' });
        const client = await admin.connect();
        try {
          await client.query('BEGIN');
          // An independent append must be visible even before deferred guards run.
          await client.query(
            `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
             SELECT route,subject_id,3,'propose',current_release,gen_random_uuid()
             FROM semantic.subject WHERE (route,subject_id)=($1,$2)`,
            [route, id],
          );
          const identity = await readIdentity.run(client, {
            route,
            subject_id: id,
            partition_no: partitionOf(route),
            link_consumer: '',
            observe_global_heads: false,
          });
          expect(identity?.revision).toBe(3);
          // Each Link read must see the pending append. The label still belongs to edit 2.
          const key = { route, subject_id: id };
          const property = 'schema:datePublished';
          const points = jsonParameter([{ ...key, idx: 0, slot_id: slotId(id, property) }]);
          expect((await readEndpoints.run(client, endpointInput([{ id, named: true }])))[0]?.revision).toBe(3);
          expect((await readDatePoints.run(client, { points, property }))[0]?.revision).toBe(3);
          expect((await readDateHead.run(client, key))?.revision).toBe(3);
          expect((await readMergeHead.run(client, key))?.revision).toBe(3);
          expect((await readHolder.run(client, key))[0]).toMatchObject({ revision: 3, fact_revision: 2 });
          await client.query('SET CONSTRAINTS semantic.revision_head IMMEDIATE');
          const cleared = await client.query(
            'SELECT current_revision FROM semantic.subject WHERE (route,subject_id)=($1,$2)',
            [route, id],
          );
          expect(cleared.rows[0].current_revision).toBeNull();
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
        expect(await state()).toEqual(edited);
      }
    }
    expect((await request('POST', '/v1/subjects', { type: 'schema:Book', labels: {} })).status).toBe(400);
    const { rows } = await admin.query("SELECT count(*)::int AS count FROM semantic.subject WHERE type='schema:Book'");
    expect(rows[0].count).toBe(cases.length);

    const tag = (
      await accepted(
        await request('POST', '/v1/subjects', { type: 'skos:Concept', labels: { en: 'Book birth keyword' } }),
        201,
      )
    ).subject.id as string;
    const statement = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
    const bookWithStatements = (name: string) => ({
      type: 'schema:Book',
      labels: { en: name },
      statements: {
        'schema:keywords': [statement('schema:keywords', tag)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
      },
    });
    const scopedSeal = (sql: string) =>
      sql.includes('INSERT INTO core.record_history_source_set') && sql.includes('s.sealed AND s.native_xid');
    for (const [name, batched] of [
      ['Fresh multi component', true],
      ['Retained multi component', false],
    ] as const) {
      const key = crypto.randomUUID();
      const input = bookWithStatements(name);
      const trace = observeSql(pool);
      const created = await request('POST', '/v1/subjects', input, key).finally(() => trace.close());
      const body = await accepted(created, 201);
      const id = body.subject.id as string;
      const route = routeOf(id)!;
      const writes = trace.records.map(({ statement }) => statement);
      expect(writes.filter((sql) => sql.includes('FROM semantic.create_subject_and_revision('))).toHaveLength(1);
      expect(writes.filter((sql) => sql.includes('INSERT INTO semantic.record_source_set('))).toHaveLength(0);
      expect(writes.filter((sql) => sql.includes('AS agent_verified'))).toHaveLength(1);
      expect(writes.filter((sql) => sql.includes('SELECT * FROM semantic.identity_epoch_mapping'))).toEqual([
        expect.stringContaining('WHERE $2::integer / 16 = $1::integer AND route=$2 AND original=$3::uuid FOR UPDATE'),
      ]);
      const transfer = writes.find((sql) => sql.includes('FROM pg_advisory_xact_lock($1::integer, $2::integer)'));
      expect(transfer).toContain("set_config('lock_timeout','200ms',true)");
      expect(transfer).toContain("set_config('statement_timeout',$3,true)");
      const opening = openBookPage['~standard'].query.text;
      expect(opening).toContain('semantic.write_initial_book_body(');
      expect(writes.some((sql) => sql.includes('semantic.append_record_source_set('))).toBe(false);
      expect(writes.some((sql) => sql.includes('INSERT INTO semantic.fact ('))).toBe(false);
      expect(writes.filter((sql) => sql === opening)).toHaveLength(1);
      for (const separate of [countSubject, readTargets, readPageSources, initializePoint, sealSource]) {
        expect(writes).not.toContain(separate['~standard'].query.text);
        expect(writes).not.toContain(separate.sql);
      }
      expect(writes.indexOf(opening)).toBeLessThan(writes.indexOf(initializeComponents['~standard'].query.text));
      expect(writes.filter(scopedSeal)).toHaveLength(1);
      expect(writes.some((sql) => sql.includes('FROM semantic.record_source_set') && sql.includes('AND sealed'))).toBe(
        false,
      );
      expect(writes.filter((sql) => sql === initializeComponents['~standard'].query.text)).toHaveLength(1);
      expect(writes.filter((sql) => sql === insertChange['~standard'].query.text)).toHaveLength(batched ? 0 : 3);

      const page = async () =>
        (
          await admin.query(
            `SELECT p.readiness, p.evidence, p.change_position::int, p.completed_position::int, p.witnesses,
                  (SELECT jsonb_agg(to_jsonb(c) - ARRAY['route','subject_id'] ORDER BY c.position)
                   FROM semantic.subject_page_change c WHERE (c.route,c.subject_id)=($1,$2)) AS changes
           FROM semantic.subject_page_publication p WHERE (p.route,p.subject_id)=($1,$2)`,
            [route, id],
          )
        ).rows[0];
      const published = await page();
      expect(published).toMatchObject({
        readiness: 'ready',
        evidence: 'known',
        change_position: 3,
        completed_position: 3,
      });
      expect(published.changes.map(({ position }: { position: number }) => position)).toEqual([1, 2, 3]);
      expect(published.witnesses).toEqual(
        published.changes.flatMap(
          ({ component_kind: kind, component_key: key }: { component_kind: string; component_key: string }) =>
            kind === 'label' ? [] : [{ kind, key }],
        ),
      );
      const { rows: ownerDeltas } = await admin.query(
        `SELECT d.owner_key, d.present, d.source_version::text AS version,
                delta.value->>'eventId'=d.event_id AS exact_event,
                delta.value->'owner'->>'key'=d.owner_key AND delta.value->'present'=to_jsonb(d.present) AS exact_owner
         FROM semantic.subject_page_dependency d
         JOIN core.outbox o ON (o.partition_no,o.subject,o.type)=(d.route/16,d.subject_id::text,$3)
         CROSS JOIN LATERAL jsonb_array_elements(o.data->'deltas') delta(value)
         WHERE (d.route,d.subject_id)=($1,$2) AND delta.value->>'eventId'=d.event_id
         ORDER BY d.present`,
        [route, id, SUBJECT_PAGE_DEPENDENCIES_CHANGED],
      );
      expect(ownerDeltas).toEqual([
        ...(!batched ? [{ owner_key: id, present: false, version: '2', exact_event: true, exact_owner: true }] : []),
        { owner_key: tag, present: true, version: '1', exact_event: true, exact_owner: true },
      ]);
      const committed = await admin.query(
        `SELECT EXISTS(
                  SELECT FROM semantic.erasure_delivery d JOIN semantic.erasure_source_commit c
                   ON (c.partition_no,c.transaction_id,c.position,c.epoch)=
                      (d.partition_no,d.original_transaction_id,d.source_position,d.original_epoch)
                  WHERE (d.partition_no,d.source_position,d.original_transaction_id,d.original_epoch)=
                        (r.partition_no,r.position,r.transaction_id,r.epoch)
                    AND d.complete AND d.after_account=r.principal_id AND d.xmin=r.xmin AND c.xmin=r.xmin
                ) AS enrolled,
                (SELECT count(*)::int FROM semantic.erasure_original p
                   CROSS JOIN LATERAL semantic.original_role_records(p) f
                  WHERE (p.partition_no,p.transaction_id,p.account_id)=(r.partition_no,r.transaction_id,r.principal_id)
                    AND p.xmin=r.xmin AND f.native_present) AS roles,
                (SELECT count(*)::int FROM semantic.erasure_locator l
                  WHERE (l.partition_no,l.delivery_position)=(r.partition_no,r.position)) AS locator_writes,
                (SELECT count(*)::int FROM semantic.erasure_source_record sr
                  WHERE (sr.partition_no,sr.source_transaction_id)=(r.partition_no,r.transaction_id)) AS source_writes,
                (SELECT sum(w.visible)::int FROM public.book_birth_partition_writes w
                 WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS counted,
                (SELECT count(*)::int FROM public.book_birth_partition_writes w
                 WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS home_writes,
                (SELECT sum(w.population)::int FROM public.book_birth_partition_writes w
                 WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS population,
                (SELECT sum(w.canonical)::int FROM public.book_birth_partition_writes w
                 WHERE w.home_no=b.route/16 AND w.xmin=b.xmin) AS generation,
                ARRAY(SELECT m.members FROM public.book_birth_source_batches m WHERE m.xmin=b.xmin) AS source_batches,
                (SELECT cardinality(s.initial_sources) FROM semantic.record_source_set s
                  WHERE (s.partition_no,s.transaction_id)=(r.partition_no,r.transaction_id)) AS initial_sources,
                r.transaction_id::text AS transaction_id,
                ARRAY(SELECT o.type FROM core.outbox o WHERE (o.partition_no,o.position)=(r.partition_no,r.position)
                      ORDER BY o.event_seq) AS events
         FROM semantic.subject b JOIN core.receipt r
           ON (r.partition_no,r.transaction_id)=(b.route/16,b.recorded_transaction_id)
         WHERE (b.route,b.subject_id)=($1,$2)`,
        [route, id],
      );
      expect(committed.rows[0]).toMatchObject({
        enrolled: true,
        roles: 23,
        locator_writes: 0,
        source_writes: 0,
        counted: 1,
        home_writes: 1,
        population: 1,
        generation: 4,
        source_batches: [],
        initial_sources: 3,
      });
      expect(committed.rows[0]?.events).toEqual([
        'com.rezics.subject.created.v1',
        LINKS_CHANGED,
        SUBJECT_PAGE_DEPENDENCIES_CHANGED,
      ]);
      expect(await history(route, id)).toEqual([
        { sealed: true, members: 3, receipts: 1, events: committed.rows[0]?.events.length, exact_positions: true },
      ]);
      const term = { kind: 'terms', subjectId: id, revision: 1, field: 'labels', language: 'en' } as const;
      const lookup = (frontier: string | null) =>
        pageSemanticRecordSourceSets({ pool }, term, { frontier, limit: 1, deadline: Date.now() + 5000 });
      const first = await lookup(null);
      expect(first.sets.map((s) => s.locator.transactionId)).toEqual([committed.rows[0].transaction_id]);
      expect(first.frontier).not.toBeNull();
      expect((await lookup(first.frontier)).sets).toEqual([]);
      await expect(
        admin.query(
          'UPDATE semantic.record_source_set SET initial_sources=NULL WHERE partition_no=$1 AND transaction_id=$2',
          [Math.floor(route / 16), committed.rows[0].transaction_id],
        ),
      ).rejects.toThrow('Immutable');
      const replayTrace = observeSql(pool);
      const replay = await request('POST', '/v1/subjects', input, key).finally(() => replayTrace.close());
      expect(await accepted(replay, 201)).toEqual(body);
      expect(replayTrace.records.some(({ statement }) => statement === opening)).toBe(false);
      expect(await page()).toEqual(published);
      // Count all committed marker writes across creation and receipt replay.
      // The canonical rating reset still needs its own stamp on the same commit.
      const markers = await admin.query(
        `SELECT m.stamp=c.stamp AND c.stamp=c.base_stamp AND m.xmin=c.xmin AS both_streams,
                EXISTS (SELECT FROM rating.collection_reset r
                        WHERE r.partition_no=c.route/16 AND r.scope='canonical'
                          AND r.xmin=c.xmin AND r.stamp<>c.stamp) AS separate_rating
         FROM public.book_birth_markers m JOIN semantic.collection_change c ON c.subject_id=m.subject_id
         WHERE c.route=$1 AND m.subject_id=$2`,
        [route, id],
      );
      expect(markers.rows).toEqual([{ both_streams: true, separate_rating: true }]);
    }

    // A candidate may have acquired an exact Source owner by the end of the Fact write.
    // Keep its dependency while suppressing the withdrawn component.
    const owner = tupleRoute(routeKey, 'openlibrary', 'book-page');
    await admin.query(
      `INSERT INTO content.source_fences
         (route, source, external_id, field_group, taken_down, security_revision, taken_down_at, takedown_id)
       VALUES ($1, 'openlibrary', 'book-page', 'facts', true, 1, clock_timestamp(), $2)`,
      [owner, crypto.randomUUID()],
    );
    await admin.query(`
      CREATE FUNCTION public.seed_book_fact_source() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO semantic.subject_page_source(route,subject_id,candidate_id,owner_route,owner_key)
        VALUES(NEW.route,NEW.subject_id,NEW.statement_id,${owner},'[${owner},"openlibrary","book-page","facts"]');
        RETURN NULL;
      END $$;
      CREATE TRIGGER seed_book_fact_source AFTER INSERT ON semantic.fact
      FOR EACH ROW WHEN (NEW.property='schema:wordCount') EXECUTE FUNCTION public.seed_book_fact_source()
    `);
    const fencedTrace = observeSql(pool);
    try {
      const fenced = await accepted(await request('POST', '/v1/subjects', bookWithStatements('Fenced count')), 201);
      const id = fenced.subject.id as string;
      const inputs = fencedTrace.records.map(({ statement }) => statement);
      expect(inputs.filter((sql) => sql === openBookPage['~standard'].query.text)).toHaveLength(1);
      expect(inputs).toContain(readPageSources['~standard'].query.text);
      const { rows } = await admin.query(
        `SELECT c.shown, c.digest, d.owner_route, d.present, p.change_position::int AS changes
         FROM semantic.subject_page_component c
         JOIN semantic.subject_page_publication p USING (route,subject_id)
         JOIN semantic.subject_page_dependency d
           ON (d.route,d.subject_id,d.component_key)=(c.route,c.subject_id,'fact:' || c.component_key)
         WHERE (c.route,c.subject_id)=($1,$2) AND c.component_kind='fact' AND d.owner_kind='source-fence'`,
        [routeOf(id), id],
      );
      expect(rows).toEqual([{ shown: false, digest: null, owner_route: owner, present: true, changes: 2 }]);
    } finally {
      await fencedTrace.close();
      await admin.query('DROP TRIGGER seed_book_fact_source ON semantic.fact');
    }

    // Suppress the native state change so the History statement must reject an unsealed owner.
    await admin.query(`
      CREATE FUNCTION public.refuse_book_source_seal() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN OLD; END $$;
      CREATE TRIGGER refuse_book_source_seal BEFORE UPDATE ON semantic.record_source_set
      FOR EACH ROW WHEN (NEW.sealed AND NOT OLD.sealed) EXECUTE FUNCTION public.refuse_book_source_seal()
    `);
    const key = crypto.randomUUID();
    const rejectedName = 'Unsealed Book source';
    const rejectedInput = bookWithStatements(rejectedName);
    const refusedTrace = observeSql(pool);
    try {
      const refused = await request('POST', '/v1/subjects', rejectedInput, key);
      expect(refused.status).toBe(500);
      const seals = refusedTrace.records.filter(({ statement: sql }) => scopedSeal(sql));
      expect(seals).toHaveLength(1);
      const checked = seals[0]!;
      const settlement = refusedTrace.records
        .slice(refusedTrace.records.indexOf(checked) + 1)
        .filter(({ connectionId }) => connectionId === checked.connectionId)
        .map(({ statement: sql }) => sql);
      expect(settlement).toContain('ROLLBACK');
      expect(settlement).not.toContain('SET CONSTRAINTS ALL IMMEDIATE');
      expect(settlement).not.toContain('COMMIT');
      const bookCount = await admin.query(
        'SELECT count(*)::int AS count FROM semantic.subject WHERE canonical_name=$1',
        [rejectedName],
      );
      expect(bookCount.rows).toEqual([{ count: 0 }]);
    } finally {
      await refusedTrace.close();
      await admin.query('DROP TRIGGER refuse_book_source_seal ON semantic.record_source_set');
    }
    const retried = await accepted(await request('POST', '/v1/subjects', rejectedInput, key), 201);
    expect(await accepted(await request('POST', '/v1/subjects', rejectedInput, key), 201)).toEqual(retried);
  } finally {
    await orderedPool.end();
    await fixture.close();
  }
}, 180_000);
