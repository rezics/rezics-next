import { expect, test } from 'bun:test';
import { releaseDigest } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { parseText } from '@rezics/search-text';
import { nativePolicyCatalogueForAccess } from '../../src/access/policy-core.ts';
import anonymousPermissionRead from '../../src/access/permission-check-anonymous.sql';
import { runCommand } from '../../src/command/command.ts';
import { REVIEW_DISCOVERY_PROGRESS } from '../../src/content/review-discovery-events.ts';
import { openReviewDiscoveryWork } from '../../src/content/review-discovery-lifecycle.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import readProjectionSuffix from '../../src/events/read-projection-suffix.sql';
import { createSemanticLocatorEffect } from '../../src/semantic/account-erasure.ts';
import { canonicalGenerationAnnouncement } from '../../src/semantic/canonical-generation-delivery.ts';
import {
  CANONICAL_GENERATION_CONTINUATION,
  CANONICAL_GENERATION_DELIVERED,
} from '../../src/semantic/canonical-generation-events.ts';
import { SEMANTIC_LOCATOR_ADVANCED, SEMANTIC_LOCATOR_SCHEDULED } from '../../src/semantic/erasure-locator-receipt.ts';
import {
  SEMANTIC_EVENTS,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_WORK_COMMITTED,
} from '../../src/semantic/events.ts';
import identityMappingPage from '../../src/semantic/identity-epoch-page-mappings.sql';
import identityMappingSources from '../../src/semantic/identity-epoch-read-sources.sql';
import { readIdentitySubjectScope } from '../../src/semantic/identity-subject-directory.ts';
import identityPoints from '../../src/semantic/public-filter-identity-points.sql';
import identityFloors from '../../src/semantic/public-filter-identity-floors.sql';
import candidateAnchors from '../../src/semantic/search-candidate-anchors.sql';
import bookContent from '../../src/semantic/search-candidate-content.sql';
import bookTerms from '../../src/semantic/search-candidate-terms.sql';
import {
  openingBookTermKeywordPage,
  openingBookTermObservation,
  searchCandidatePage,
} from '../../src/semantic/search-candidate-page.ts';
import bookStatements from '../../src/semantic/search-candidate-statements.sql';
import releaseBodies from '../../src/semantic/definitions-read-bodies.sql';
import installedFloors from '../../src/semantic/public-filter-installed-identity-floors.sql';
import {
  createPool,
  withBoundedReadOnlyTransaction,
  withConnection,
  withoutQueryAccounting,
  withQueryAccounting,
} from '../../src/database/pool.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { relationSource } from '../../src/semantic/search-relations.ts';
import readBookKeywordPrefix from '../../src/semantic/search-book-keyword-prefix.sql';
import readRelationCursors from '../../src/semantic/search-selected-cursors.sql';
import { anyCurrentMatch } from '../../src/search/current-filter-plan.ts';
import { prepareProjectionBuildSql } from '../../src/semantic/public-filter-projection-build-write.ts';
import { holdsCurrentStatements } from '../../src/search/current-leaf.ts';
import { readPopulationProjection } from '../../src/search/public-filter-preparation-segment.ts';
import { readStatementAs } from '../../src/semantic/statement-disclosure.ts';
import {
  activeRelease,
  createActiveRelationReleaseObserver,
  readRelease,
} from '../../src/semantic/definition-release-read.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import { currentDiscoveryCandidates } from '../../src/search/discovery-current.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryEngineHit } from '../../src/search/discovery.ts';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import readRelationSubjects from '../../src/semantic/search-source-subjects.sql';
import readSelectedProbes from '../../src/semantic/search-selected-probe-batch.sql';
import writeSelectedProgress from '../../src/semantic/search-selected-progress.sql';
import rebuildSelection from '../../src/semantic/search-selected-rebuild.sql';
import {
  hasOnlyDirectKeywordDependency,
  retainedPublicFilterProjectionDependenciesCurrent,
} from '../../src/semantic/public-filter-projection.ts';
import {
  capturedStep,
  complete,
  fixture,
  indexed,
  nativeProducer,
  readContext,
  snak,
  statement,
} from './support/public-filter-source.ts';

test('a withdrawal cannot stand in for a foreign qualifier or citation on the selected keyword', () => {
  const tag = Bun.randomUUIDv7();
  const value = (content: string) => ({ type: 'value', content });
  const body = {
    value: value(tag),
    references: [{ parts: [{ property: 'schema:url', value: value('https://example.org/work') }] }],
  };
  const eligible = (row: unknown) => hasOnlyDirectKeywordDependency(row, bundledRelease, tag);
  expect(eligible(body)).toBe(true);
  const foreign = { property: 'schema:keywords', value: value(Bun.randomUUIDv7()) };
  expect(eligible({ ...body, qualifiers: [foreign] })).toBe(false);
  expect(eligible({ ...body, references: [{ parts: [foreign] }] })).toBe(false);
  expect(eligible({ ...body, references: [{ parts: [{ ...foreign, property: 'unknown:property' }] }] })).toBe(false);
  expect(eligible({ ...body, value: foreign.value })).toBe(false);
  expect(eligible(null)).toBe(false);
});

test('catalogue custody sees qualifiers, reference parts and unpublished proposals, including a late reference', async () => {
  const f = await fixture({ isolated: true });
  try {
    await f.db.admin.query('SELECT semantic.enable_catalogue_withdrawals()');
    const author = await f.create();
    const other = await f.create();
    const book = await f.create('schema:Book');
    const third = newId(791);
    const body = {
      ...statement('schema:author', author),
      qualifiers: [snak('ex:left', other)],
      references: [{ parts: [snak('ex:right', third)] }],
    };
    const targets = await f.db.admin.query(
      `SELECT v.id FROM unnest($1::uuid[]) v(id)
       WHERE sha256(uuid_send(v.id)) IN (SELECT semantic.catalogue_targets($2::jsonb))`,
      [[author, other, third, book], JSON.stringify(body)],
    );
    expect(targets.rows.map((row) => row.id).sort()).toEqual([author, other, third].sort());
    const original = Bun.randomUUIDv7();
    await f.db.admin.query('INSERT INTO semantic.catalogue_target VALUES(sha256(uuid_send($1::uuid)),false,$2)', [
      author,
      original,
    ]);
    await f.propose(book, author);
    const held = await f.db.admin.query(
      'SELECT referenced, claimed_by FROM semantic.catalogue_target WHERE fingerprint=sha256(uuid_send($1::uuid))',
      [author],
    );
    expect(held.rows).toEqual([{ referenced: true, claimed_by: original }]);
    await f.create('schema:Book', { 'schema:author': [statement('schema:author', other)] });
    const written = await f.db.admin.query(
      'SELECT referenced,claimed_by FROM semantic.catalogue_target WHERE fingerprint=sha256(uuid_send($1::uuid))',
      [other],
    );
    expect(written.rows).toEqual([{ referenced: true, claimed_by: null }]);
    await expect(f.db.admin.query('SELECT semantic.enable_catalogue_withdrawals()')).rejects.toThrow('empty statement');
  } finally {
    await f.close();
  }
});

test('a failed qualifier cannot hide a matching witness from the next relation probe', async () => {
  const f = await fixture({ isolated: true });
  try {
    const value = await f.create();
    const role = await f.create('skos:Concept');
    const other = await f.create('skos:Concept');
    const property = 'ex:credit';
    const subject = await f.create('schema:Book', {
      [property]: [statement(property, value, [snak('ex:left', role)])],
    });
    const source = relationSource(f.db.pool, f.config.routeKey);
    const prepare = (key: string) =>
      source.preparePage([{ subject, property, value, qualifiers: [{ property: 'ex:left', in: [key] }] }]);
    expect(await (await prepare(other)).match()).toEqual(['not_proven']);
    const matching = await prepare(role);
    expect(await matching.match()).toEqual([true]);
    expect(await matching.revalidate()).toBe(true);
  } finally {
    await f.close();
  }
}, 180_000);

test('the first fresh Book keyword probe sees a restored selected witness', async () => {
  const f = await fixture({ isolated: true });
  try {
    const property = 'schema:keywords';
    const release = structuredClone(f.meaning.release);
    release.catalogue.version = '2';
    const book = release.types['schema:Book']!;
    book.facets = [...(book.facets ?? []), property].sort();
    const head = (await activeRelease(f.db.pool))!.head;
    const { digest } = await f.post('/v1/definitions/releases', { release });
    await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: head });

    const value = await f.create('skos:Concept');
    const subject = await f.create('schema:Book', { [property]: [statement(property, value)] });
    const source = relationSource(f.db.pool, f.config.routeKey);
    const prepare = () => source.preparePage([{ subject, property, value, proveAbsence: true }]);
    const opening = await prepare();
    expect(await opening.match()).toEqual([true]);

    await f.post(`/v1/subjects/${value}:hide`, { reason: 'Withdraw the Book keyword target' });
    expect(await opening.revalidate()).toBe(false);
    expect(await (await prepare()).match()).toEqual(['not_proven']);
    const cursor = await f.db.admin.query<{ after_slot: string }>(
      `SELECT after_slot::text FROM semantic.search_relation_probe
       WHERE (route,subject_id,property,value)=($1,$2,$3,$4)`,
      [routeOf(subject), subject, property, value],
    );
    expect(cursor.rows).toHaveLength(1);
    expect(cursor.rows[0]!.after_slot).not.toBe('00000000-0000-0000-0000-000000000000');

    await f.post(`/v1/subjects/${value}:restore`, { reason: 'Restore the Book keyword target' });
    const restored = await prepare();
    expect(await restored.match()).toEqual([true]);
    expect(await restored.revalidate()).toBe(true);
  } finally {
    await f.close();
  }
}, 180_000);

test('native Book card anchors ignore only complete standalone publication notifications', async () => {
  const f = await fixture({ isolated: true, bookSearchFacets: true });
  try {
    const id = await f.create('schema:Book');
    const other = await f.create('schema:Book');
    const home = partitionOf(routeOf(id)!);
    const repairs: string[] = [];
    const reader = searchCandidatePage(f.db.pool, f.config.routeKey, async (_, pending) => {
      repairs.push(pending.id);
    });
    const first = (await reader.readBookFilterCandidates([id]))!.get(home)!;
    const before = new Map([[home, { epoch: first.epoch!, position: first.position }]]);
    let suffixReads = 0;
    let commands = 0;
    const read = (baseline = before, ids = [id]) =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, _values, dispatch) {
            commands++;
            if (sql === readProjectionSuffix.sql) suffixReads++;
            return dispatch();
          },
        },
        () => reader.readAnchors(ids, readContext().deadline, baseline),
      );
    const stable = (await read()).get(home)!;
    expect(stable.position).toBe(first.position);
    expect(stable.epoch).toBe(first.epoch);
    expect(stable.subjects).toEqual([
      {
        id,
        type: 'schema:Book',
        visibility: 'visible',
        redirect: null,
        securityRevision: first.subjects[0]!.securityRevision,
      },
    ]);
    expect(suffixReads).toBe(0);
    expect(commands).toBe(3);
    expect((await read(before, [id, id])).get(home)).toEqual(stable);
    expect(commands).toBe(6);

    const found = (await reader.readBookFilterCandidates([other, id]))!;
    const expected = new Map(
      [...found].map(([partition, { epoch, position }]) => [partition, { epoch: epoch!, position }]),
    );
    const paired = await read(expected, [other, id]);
    expect(commands).toBe(9);
    expect([...paired.values()].flatMap(({ subjects }) => subjects.map((subject) => subject.id))).toEqual([other, id]);

    let missingHome = (home + 1) % 4096;
    if (partitionOf(routeOf(other)!) === missingHome) missingHome = (home + 2) % 4096;
    const missing = newId(missingHome * 16);
    const empty = (await reader.readBookFilterCandidates([missing]))!.get(missingHome)!;
    const both = new Map([...before, [missingHome, { epoch: empty.epoch!, position: empty.position }]] as const);
    const withMissing = await read(both, [missing, id]);
    expect(withMissing.get(home)).toEqual(stable);
    expect(withMissing.get(missingHome)).toEqual(empty);
    const differentEpoch = new Map([[home, { ...before.get(home)!, epoch: first.epoch! + 1 }]]);
    const beforeDifferentEpoch = commands;
    expect((await read(differentEpoch)).get(home)).toEqual(stable);
    expect(commands).toBeGreaterThan(beforeDifferentEpoch + 3);
    expect(suffixReads).toBe(0);

    await f.db.admin.query('UPDATE semantic.search_selection_state SET ready=false WHERE route=$1 AND subject_id=$2', [
      routeOf(id),
      id,
    ]);
    try {
      await expect(read()).rejects.toMatchObject({ reason: 'contention', partition: home });
      expect(repairs).toEqual([id]);
    } finally {
      await f.db.admin.query('UPDATE semantic.search_selection_state SET ready=true WHERE route=$1 AND subject_id=$2', [
        routeOf(id),
        id,
      ]);
    }
    await runCommand(f.db.pool, { maintenance: true, partition: home }, async (tx) => ({
      value: null,
      events: await canonicalGenerationAnnouncement(tx, home, false),
    }));
    const continuation = { type: CANONICAL_GENERATION_CONTINUATION, data: { after: home, limit: 200 } };
    await runCommand(f.db.pool, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [continuation],
    }));
    const continued = (await read()).get(home)!;
    expect(continued).toEqual({ ...stable, position: first.position + 2n, bookUnchangedSince: first.position });
    expect(suffixReads).toBe(1);
    const notifyDelivery = (partition: number, generation: string) =>
      runCommand(f.db.pool, { maintenance: true, partition: home }, async () => ({
        value: null,
        events: [{ type: CANONICAL_GENERATION_DELIVERED, data: { partition, generation } }],
      }));
    await notifyDelivery(home, '1');
    const delivered = (await read()).get(home)!;
    expect(delivered).toEqual({ ...continued, position: continued.position + 1n });

    const bookEvents: CloudEvent[] = [];
    await readBatch(f.db.pool, {
      partition: home,
      consumer: 'test_book_anchor_review_progress',
      async apply(envelopes) {
        bookEvents.push(...envelopes.flatMap(({ events }) => events));
      },
    });
    const birth = bookEvents.find((event) => event.type === 'com.rezics.subject.created.v1' && event.subject === id);
    if (!birth) throw new Error('Missing Book birth for Review discovery');
    const progress = await openReviewDiscoveryWork(f.db.pool, birth);
    expect(progress).toEqual({ route: home * 16, id: birth.id });
    const afterReview = (await read()).get(home)!;
    expect(afterReview).toEqual({ ...delivered, position: delivered.position + 1n });
    const close = () =>
      withBoundedReadOnlyTransaction(f.db.pool, readContext().deadline, async (client) =>
        (await reader.readBookAnchorsOnSnapshot(client, [id], readContext().deadline, before)).get(home),
      );
    expect(await close()).toEqual(afterReview);
    const coordinates = [home, afterReview.position.toString(), REVIEW_DISCOVERY_PROGRESS];
    const changeRoute = (route: number) =>
      f.db.admin.query(
        `UPDATE core.outbox SET data=jsonb_set(data,'{route}',to_jsonb($4::integer))
         WHERE (partition_no,position,type)=($1,$2,$3) AND event_seq=0 AND event_count=1`,
        [...coordinates, route],
      );
    expect((await changeRoute(((home + 1) % 4096) * 16)).rowCount).toBe(1);
    try {
      expect((await read()).get(home)?.bookUnchangedSince).toBeUndefined();
      expect((await close())?.bookUnchangedSince).toBeUndefined();
    } finally {
      expect((await changeRoute(home * 16)).rowCount).toBe(1);
    }

    // The page worker can move this home during a ranked visit. A new
    // producer role needs an explicit review before it can cross that cut.
    const roles = ['bootstrap', 'subject', 'fanout', 'dependency', 'owner', 'delivery'];
    const declared = SEMANTIC_EVENTS[SUBJECT_PAGE_WORK_COMMITTED].properties.kind.anyOf;
    expect(declared.map((role) => role.const).sort()).toEqual([...roles].sort());
    const pageWork = (kind: string) => ({ type: SUBJECT_PAGE_WORK_COMMITTED, data: { partition: home, kind } });
    for (const kind of roles)
      await runCommand(f.db.pool, { maintenance: true, partition: home }, async () => ({
        value: null,
        events: [pageWork(kind)],
      }));
    const published = (await read()).get(home)!;
    expect(published).toEqual({ ...afterReview, position: afterReview.position + BigInt(roles.length) });
    expect(await close()).toEqual(published);
    const changeProgress = (partition: number, kind: string, subject: string | null = null) =>
      f.db.admin.query(
        `UPDATE core.outbox SET data=$4::jsonb, subject=$5
         WHERE (partition_no,position,type)=($1,$2,$3) AND event_seq=0 AND event_count=1`,
        [home, published.position.toString(), SUBJECT_PAGE_WORK_COMMITTED, { partition, kind }, subject],
      );
    try {
      for (const [partition, kind, subject] of [
        [missingHome, 'delivery', null],
        [home, 'unknown', null],
        [home, 'delivery', id],
      ] as const) {
        expect((await changeProgress(partition, kind, subject)).rowCount).toBe(1);
        expect((await read()).get(home)?.bookUnchangedSince).toBeUndefined();
        expect((await close())?.bookUnchangedSince).toBeUndefined();
      }
    } finally {
      expect((await changeProgress(home, 'delivery')).rowCount).toBe(1);
    }
    expect(await close()).toEqual(published);

    await f.post(`/v1/subjects/${id}:hide`, { reason: 'Withdraw the Book card' });
    const withdrawn = (await read()).get(home)!;
    expect(withdrawn.position).toBeGreaterThan(continued.position);
    expect(withdrawn.bookUnchangedSince).toBeUndefined();
    expect(withdrawn.subjects[0]).toMatchObject({ id, visibility: 'hidden' });
    const afterWithdrawal = new Map([[home, { epoch: withdrawn.epoch!, position: withdrawn.position }]]);
    await notifyDelivery(missingHome, '1');
    const foreign = (await read(afterWithdrawal)).get(home)!;
    expect(foreign.bookUnchangedSince).toBeUndefined();
    const afterForeign = new Map([[home, { epoch: foreign.epoch!, position: foreign.position }]]);
    await notifyDelivery(home, '9223372036854775808');
    const invalid = (await read(afterForeign)).get(home)!;
    expect(invalid.bookUnchangedSince).toBeUndefined();
    const afterInvalid = new Map([[home, { epoch: invalid.epoch!, position: invalid.position }]]);
    await runCommand(f.db.pool, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [pageWork('subject'), continuation],
    }));
    expect((await read(afterInvalid)).get(home)!.bookUnchangedSince).toBeUndefined();
    await f.db.admin.query(
      "UPDATE core.partition SET write_state='moved',moved_to='test-other-node' WHERE partition_no=$1",
      [missingHome],
    );
    await expect(read(both, [missing, id])).rejects.toMatchObject({ reason: 'moved', partition: missingHome });
  } finally {
    await f.close();
  }
});

test('native Book anchors stay current across another qualified birth on the same home', async () => {
  const f = await fixture({ bookSearchFacets: true });
  try {
    const tag = await f.create('skos:Concept');
    const facts = {
      'schema:keywords': [statement('schema:keywords', tag)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
    };
    const id = await f.create('schema:Book', facts);
    const home = partitionOf(routeOf(id)!);
    const reader = searchCandidatePage(f.db.pool, f.config.routeKey, async () => {});
    const deadline = readContext().deadline;
    const first = (await reader.readBookFilterCandidates([id], deadline))!.get(home)!;
    const positions = new Map([[home, { epoch: first.epoch!, position: first.position }]]);
    const before = (await reader.readAnchors([id], deadline, positions)).get(home)!;
    const borrowed = (ids: readonly string[]) =>
      withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) =>
        (await reader.readBookAnchorsOnSnapshot(client, ids, deadline, positions)).get(home),
      );
    expect(await borrowed([id])).toEqual(before);
    const keywords = await relationSource(f.db.pool, f.config.routeKey).prepareBookKeywords([id], [tag], deadline);
    expect(keywords.matches).toEqual([true]);

    let suffix = 0;
    function sameHomeKey() {
      for (let tries = 0; tries < 65_536; tries++) {
        const key = '11111111-0000-4000-9000-' + String(++suffix).padStart(12, '0');
        if (partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, key).route) === home) return key;
      }
      throw new Error('Could not allocate a same-home fixture key');
    }
    await f.create('schema:Book', {}, sameHomeKey());
    const born = await f.create('schema:Book', facts, sameHomeKey());
    expect(partitionOf(routeOf(born)!)).toBe(home);
    const afterBirth = (await reader.readAnchors([id], deadline, positions)).get(home);
    expect(afterBirth).toEqual({
      ...before,
      position: first.position + 2n,
      bookUnchangedSince: first.position,
    });
    expect(await borrowed([id])).toEqual(afterBirth);
    expect(await keywords.revalidate()).toBe(true);

    const includesBirth = (await reader.readAnchors([id, born], deadline, positions)).get(home)!;
    expect(includesBirth.bookUnchangedSince).toBeUndefined();
    expect(includesBirth.subjects.map(({ id }) => id)).toEqual([id, born]);
    expect(await borrowed([id, born])).toEqual(includesBirth);

    const birthPoint = [home, String(first.position + 2n), SUBJECT_PAGE_DEPENDENCIES_CHANGED];
    const original = await f.db.admin.query<{ data: unknown }>(
      'SELECT data FROM core.outbox WHERE (partition_no,position,type)=($1,$2,$3)',
      birthPoint,
    );
    expect(original.rows).toHaveLength(1);
    const unmatched = await f.db.admin.query(
      `UPDATE core.outbox SET data=jsonb_set(data,'{deltas,0,component,key}',to_jsonb($4::text))
       WHERE (partition_no,position,type)=($1,$2,$3)`,
      [...birthPoint, newId(0)],
    );
    expect(unmatched.rowCount).toBe(1);
    try {
      expect((await reader.readAnchors([id], deadline, positions)).get(home)?.bookUnchangedSince).toBeUndefined();
    } finally {
      await f.db.admin.query('UPDATE core.outbox SET data=$4 WHERE (partition_no,position,type)=($1,$2,$3)', [
        ...birthPoint,
        JSON.stringify(original.rows[0]!.data),
      ]);
    }
    await f.create('schema:Person', {}, sameHomeKey());
    expect((await reader.readAnchors([id], deadline, positions)).get(home)?.bookUnchangedSince).toBeUndefined();
  } finally {
    await f.close();
  }
});

test('native Book anchors stay current across completed locator delivery for an existing Book', async () => {
  const f = await fixture({ isolated: true, bookSearchFacets: true });
  try {
    const tag = await f.create('skos:Concept');
    const authorHome = partitionOf(routeOf(f.accounts.editor)!);
    const key = Array.from({ length: 16 }, (_, index) => `book-locator-anchor-${index}`).find(
      (key) => partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, key).route) !== authorHome,
    );
    if (!key) throw new Error('Could not allocate a Book outside the author home');
    const { subject } = await f.post(
      '/v1/subjects',
      {
        type: 'schema:Book',
        // Ten labels exceed both original delivery packets. Smaller births can
        // already be complete before the relay sees the creation event.
        labels: {
          en: 'Book',
          fr: 'Livre',
          de: 'Buch',
          es: 'Libro',
          nl: 'Boek',
          ja: '原本',
          it: 'Libro',
          pl: 'Książka',
          sv: 'Bok',
          pt: 'Livro',
        },
        statements: {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
        },
      },
      key,
    );
    const id = subject.id as string;
    const home = partitionOf(routeOf(id)!);
    expect(home).not.toBe(authorHome);
    const reader = searchCandidatePage(f.db.pool, f.config.routeKey, async () => {});
    const events: CloudEvent[] = [];
    await readBatch(f.db.pool, {
      partition: home,
      consumer: 'test_book_anchor_locators',
      async apply(envelopes) {
        events.push(...envelopes.flatMap(({ events }) => events));
      },
    });
    const birth = events.find((event) => event.type === 'com.rezics.subject.created.v1' && event.subject === id);
    if (!birth) throw new Error('Missing native Book creation event');
    const sourcePosition = BigInt(birth.sequence);
    const start = await f.db.admin.query(
      `SELECT EXISTS (SELECT FROM semantic.erasure_locator WHERE partition_no=$1 AND delivery_position=$2) AS pending,
         EXISTS (SELECT FROM semantic.erasure_delivery
                 WHERE partition_no=$1 AND source_position=$2 AND complete) AS complete`,
      [home, birth.sequence],
    );
    expect(start.rows).toEqual([{ pending: true, complete: false }]);
    const effect = createSemanticLocatorEffect(f.db.pool);
    await runCommand(f.db.pool, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [{ type: CANONICAL_GENERATION_CONTINUATION, data: { after: home, limit: 200 } }],
    }));
    const openAnchors = async () => {
      const opening = (await reader.readBookFilterCandidates([id]))!.get(home)!;
      const positions = new Map([[home, { epoch: opening.epoch!, position: opening.position }]]);
      const read = async (cut = positions) => (await reader.readAnchors([id], readContext().deadline, cut)).get(home)!;
      return { opening, positions, read, initial: await read() };
    };
    const original = await openAnchors();
    expect(original.initial.bookLocatorScheduledSince).toBeUndefined();
    const setPointer = (position: string, notification: string) =>
      f.db.admin.query(
        `UPDATE core.outbox SET data=jsonb_build_object('position',$3::text)
        WHERE (partition_no,position,event_seq)=($1,$2,0)`,
        [home, notification, position],
      );
    const deliver = async () => {
      for (let attempt = 0; attempt < 12; attempt++) {
        const step = await openAnchors();
        await effect.run(birth);
        const terminal = await f.db.admin.query<{ position: string; data: { position: string } }>(
          `SELECT position::text,data FROM core.outbox
           WHERE partition_no=$1 AND position>$2 AND type=$3 AND subject IS NULL AND event_count=1`,
          [home, step.opening.position.toString(), SEMANTIC_LOCATOR_ADVANCED],
        );
        if (terminal.rows.length) {
          expect(attempt).toBeGreaterThan(0);
          return { ...step, terminal: terminal.rows };
        }
        const pending = await original.read();
        expect(pending).toEqual({
          ...original.initial,
          position: step.opening.position + 1n,
          bookLocatorScheduledSince: original.opening.position,
        });
        expect(pending.bookUnchangedSince).toBeUndefined();
        if (attempt !== 0) continue;
        const deadline = readContext().deadline;
        const mounted = await withBoundedReadOnlyTransaction(f.db.pool, deadline, (client) =>
          reader.readBookAnchorsOnSnapshot(client, [id], deadline, original.positions),
        );
        expect(mounted.get(home)).toEqual(pending);
        // A preceding generation notice makes this a mixed suffix, even though
        // the schedule itself is well formed. A different epoch cannot borrow it.
        const epoch = original.opening.epoch!;
        const unproved = { ...original.initial, position: pending.position };
        for (const cut of [
          { epoch, position: sourcePosition },
          { epoch: epoch + 1, position: original.opening.position },
        ])
          expect(await original.read(new Map([[home, cut]]))).toEqual(unproved);
        const notification = pending.position.toString();
        try {
          for (const invalid of ['0', notification, sourcePosition.toString().padStart(18, '0')]) {
            expect((await setPointer(invalid, notification)).rowCount).toBe(1);
            expect(await original.read()).toEqual(unproved);
          }
          await setPointer(sourcePosition.toString(), notification);
          expect(await original.read()).toEqual(pending);
        } finally {
          await setPointer(birth.sequence, notification);
        }
      }
      throw new Error('Native Book locator did not reach its completed delivery');
    };
    const { read, initial, opening, terminal } = await deliver();
    expect(sourcePosition).toBeLessThan(original.opening.position);
    const terminalPosition = String(opening.position + 1n);
    expect(terminal).toEqual([{ position: terminalPosition, data: { position: birth.sequence } }]);
    expect(await original.read()).toEqual({
      ...original.initial,
      position: BigInt(terminalPosition),
      bookUnchangedSince: original.opening.position,
    });
    expect(await read()).toEqual({
      ...initial,
      position: opening.position + 1n,
      bookUnchangedSince: opening.position,
    });

    const scheduled = await f.db.admin.query<{ position: string }>(
      `SELECT position::text FROM core.outbox
       WHERE partition_no=$1 AND position>$2 AND position<$3 AND type=$4
         AND subject IS NULL AND event_count=1 AND data=jsonb_build_object('position',$5::text)
       ORDER BY position`,
      [home, String(original.opening.position), terminalPosition, SEMANTIC_LOCATOR_SCHEDULED, birth.sequence],
    );
    expect(scheduled.rows.length).toBeGreaterThan(0);
    const notification = scheduled.rows[0]!.position;
    try {
      expect((await setPointer(original.opening.position.toString(), notification)).rowCount).toBe(1);
      expect(await original.read()).toEqual({ ...original.initial, position: BigInt(terminalPosition) });
      expect((await read()).bookUnchangedSince).toBe(opening.position);
    } finally {
      await setPointer(birth.sequence, notification);
    }
    try {
      await setPointer(sourcePosition.toString(), terminalPosition);
      expect((await original.read()).bookUnchangedSince).toBe(original.opening.position);
      await setPointer(sourcePosition.toString().padStart(18, '0'), terminalPosition);
      expect((await original.read()).bookUnchangedSince).toBeUndefined();
    } finally {
      await setPointer(birth.sequence, terminalPosition);
    }
    const receipt = [home, sourcePosition.toString()];
    await f.db.admin.query(
      'UPDATE semantic.erasure_delivery SET complete=false WHERE (partition_no,source_position)=($1,$2)',
      receipt,
    );
    try {
      expect(await original.read()).toEqual({ ...original.initial, position: BigInt(terminalPosition) });
    } finally {
      await f.db.admin.query(
        'UPDATE semantic.erasure_delivery SET complete=true WHERE (partition_no,source_position)=($1,$2)',
        receipt,
      );
    }
    await f.post(`/v1/subjects/${id}:hide`, { reason: 'Withdraw after the locator completed' });
    const withdrawn = await original.read();
    expect(withdrawn.bookUnchangedSince).toBeUndefined();
    expect(withdrawn.bookLocatorScheduledSince).toBeUndefined();
    expect(withdrawn.subjects[0]).toMatchObject({ id, visibility: 'hidden' });
  } finally {
    await f.close();
  }
}, 120_000);

test('native Book keyword any-of gives the same current witness without probing every literal', async () => {
  const f = await fixture({ bookSearchFacets: true });
  try {
    const tag = await f.create('skos:Concept');
    const subject = await f.create('schema:Book', { 'schema:keywords': [statement('schema:keywords', tag)] });
    const tags = [...Array.from({ length: 63 }, (_, index) => newId(index)), tag];
    const source = relationSource(f.db.pool, f.config.routeKey);
    const individual = () =>
      source.match(
        partitionOf(routeOf(subject)!),
        tags.map((value) => ({
          subject,
          value,
          property: 'schema:keywords',
          proveAbsence: true,
        })),
      );
    const prepare = () => source.prepareBookKeywords([subject], tags, Date.now() + 5000);
    const observe = async <T>(run: () => Promise<T>) => {
      const reads = { prefix: 0, literal: 0 };
      const result = await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, values, dispatch) {
            if (sql === readBookKeywordPrefix['~standard'].query.text) reads.prefix++;
            if (sql === readRelationCursors['~standard'].query.text)
              reads.literal += JSON.parse(values.at(-1) as string).length;
            return dispatch();
          },
        },
        run,
      );
      return { result, reads };
    };
    const baseline = await observe(individual);
    expect(anyCurrentMatch(baseline.result)).toBe(true);
    expect(baseline.reads).toEqual({ prefix: 0, literal: 64 });
    const { result: page, reads } = await observe(prepare);
    expect(page.matches).toEqual([true]);
    expect(reads).toEqual({ prefix: 1, literal: 1 });
    expect(await page.revalidate()).toBe(true);
    await f.post(`/v1/subjects/${tag}:hide`, { reason: 'Withdraw the Book keyword witness' });
    expect(await page.revalidate()).toBe(false);
    const unavailable = await prepare();
    expect(unavailable.matches).toEqual([anyCurrentMatch(await individual())]);
    expect(unavailable.matches).toEqual(['not_proven']);
  } finally {
    await f.close();
  }
});

test('a shared Book keyword opening removes the provisional match read and still rechecks current disclosure', async () => {
  const f = await fixture({ bookSearchFacets: true });
  try {
    const tag = await f.create('skos:Concept');
    const property = 'schema:keywords';
    const wordCount = [statement('schema:wordCount', { amount: '+100001', unit: '1' })];
    const first = await f.create('schema:Book', {
      [property]: [statement(property, tag)],
      'schema:wordCount': wordCount,
    });
    const firstHome = partitionOf(routeOf(first)!);
    const otherKey = Array.from({ length: 16 }, (_, index) => `positive-keyword-book-${index}`).find((key) => {
      const { route } = subjectTarget(f.config.routeKey, f.accounts.editor, key);
      return partitionOf(route) !== firstHome;
    })!;
    const second = await f.create('schema:Book', { 'schema:wordCount': wordCount }, otherKey);
    expect(partitionOf(routeOf(second)!)).not.toBe(firstHome);
    const adoptTag = async (subject: string) => {
      const { candidate } = await f.post(`/v1/subjects/${subject}/candidates`, {
        statement: {
          ...statement(property, tag),
          references: [{ parts: [snak('schema:url', 'https://example.test/evidence')] }],
        },
      });
      await f.post(`/v1/subjects/${subject}/candidates/${candidate}:accept`, {
        context: GLOBAL_CONTEXT,
        expected_head: null,
      });
      await f.post(`/v1/subjects/${subject}:adopt`, {
        context: GLOBAL_CONTEXT,
        property,
        target: tag,
        mode: 'replace',
        selection: [{ candidate, rank: 'normal' }],
        expected_head: null,
      });
      return candidate;
    };
    const candidate = await adoptTag(second);

    const source = relationSource(f.db.pool, f.config.routeKey);
    const observe = async <T>(run: () => Promise<T>) => {
      const reads = {
        all: 0,
        checkouts: 0,
        subjects: 0,
        subjectBatches: 0,
        ownerBatches: 0,
        closingHeaders: 0,
        closingPackets: 0,
        openingPackets: 0,
        tag: 0,
        routedTag: 0,
        definitions: 0,
        selected: 0,
        selectedInputs: 0,
        selectedBatches: 0,
        cursors: 0,
        cursorBatches: 0,
        keywordBases: 0,
        standaloneKeywordBases: 0,
        keywordMappingPage: 0,
        mappingSources: 0,
        prefix: 0,
        progress: 0,
        rebuild: 0,
      };
      const result = await withQueryAccounting(
        {
          connection(dispatch) {
            reads.checkouts++;
            return dispatch();
          },
          query(sql, values, dispatch) {
            reads.all++;
            if (sql === readRelationSubjects['~standard'].query.text) {
              reads.subjects++;
              if (values[0] === null) reads.subjectBatches++;
              if (values.some((operand) => String(operand).includes(tag))) {
                reads.tag++;
                if (values[0] === null) reads.routedTag++;
              }
            }
            if (/FROM core\.partition\s+WHERE partition_no = ANY/.test(sql)) reads.ownerBatches++;
            if (sql.startsWith('/* semantic:book-keyword:closing-headers */')) {
              reads.closingHeaders++;
              if (values.some((operand) => String(operand).includes(tag))) {
                reads.tag++;
                reads.routedTag++;
              }
            }
            if (sql.startsWith('/* semantic:book-keyword:opening-packet */')) reads.openingPackets++;
            if (sql.startsWith('/* semantic:book-keyword:closing-packet */')) reads.closingPackets++;
            if (sql.includes('FROM semantic.definition_activation')) reads.definitions++;
            if (sql === readSelectedProbes['~standard'].query.text) {
              reads.selected++;
              reads.selectedInputs += (JSON.parse(String(values[1])) as unknown[]).length;
              if (values[0] === null) reads.selectedBatches++;
            }
            if (sql === readRelationCursors['~standard'].query.text) {
              reads.cursors++;
              if (values[0] === null) reads.cursorBatches++;
            }
            const directScope = sql.includes('AS direct_scope');
            if (sql.includes('FROM semantic.identity_epoch_group g') && sql.includes('g.observed_count::text')) {
              reads.keywordBases++;
              if (!directScope) reads.standaloneKeywordBases++;
            }
            if (sql === identityMappingPage.sql || directScope) reads.keywordMappingPage++;
            if (sql === identityMappingSources.sql) reads.mappingSources++;
            if (sql === readBookKeywordPrefix['~standard'].query.text) reads.prefix++;
            if (sql === writeSelectedProgress['~standard'].query.text) reads.progress++;
            if (sql === rebuildSelection['~standard'].query.text) reads.rebuild++;
            return dispatch();
          },
        },
        run,
      );
      return { reads, result };
    };
    const prepare = (subjects = [first, second], provisional = false) =>
      source.prepareBookKeywords(subjects, [tag], Date.now() + 5000, provisional ? { provisional: true } : undefined);
    for (const subjects of [[first], [first, second]]) {
      const control = await observe(async () => {
        const page = await source.preparePage(
          subjects.map((subject) => ({ subject, property, value: tag, proveAbsence: true })),
        );
        return { matches: await page.match(), current: await page.revalidate() };
      });
      const compact = await observe(async () => {
        const page = await prepare(subjects);
        return { matches: page.matches, current: await page.revalidate() };
      });
      const opened = await observe(async () => {
        const page = await prepare(subjects, true);
        return { matches: page.matches, current: await page.revalidate() };
      });
      expect(control.result).toEqual({ matches: subjects.map(() => true), current: true });
      expect(compact.result).toEqual(control.result);
      expect(opened.result).toEqual(control.result);
      expect(compact.reads.prefix).toBe(0);
      expect(compact.reads.progress).toBe(0);
      expect(compact.reads.rebuild).toBe(0);
      expect(compact.reads.selected).toBe(subjects.length + 2);
      expect(compact.reads.selectedBatches).toBe(subjects.length === 1 ? 0 : 2);
      expect(compact.reads.tag).toBe(3);
      expect(compact.reads.definitions).toBe(3);
      expect(opened.reads.selected).toBe(subjects.length + 1);
      expect(opened.reads.selectedBatches).toBe(subjects.length === 1 ? 0 : 1);
      expect(opened.reads.tag).toBe(2);
      expect(opened.reads.subjectBatches).toBe(subjects.length === 1 ? 0 : 2);
      expect(opened.reads.ownerBatches).toBe(opened.reads.subjectBatches);
      expect(opened.reads.definitions).toBe(2);
      expect(opened.reads.checkouts).toBeLessThan(compact.reads.checkouts);
      expect(opened.reads.all).toBeLessThan(compact.reads.all);
      expect(opened.reads.progress).toBe(0);
      expect(opened.reads.rebuild).toBe(0);
      expect(control.reads.tag).toBe(4 * subjects.length);
      expect(compact.reads.subjects).toBeLessThan(control.reads.subjects);
      expect(compact.reads.all).toBeLessThan(control.reads.all);
    }

    const homes = new Set([firstHome, partitionOf(routeOf(second)!)]);
    const createWithoutTag = async () => {
      const key = Array.from({ length: 16 }, (_, index) => `absent-keyword-book-${index}`).find((candidate) => {
        const { route } = subjectTarget(f.config.routeKey, f.accounts.editor, candidate);
        return !homes.has(partitionOf(route));
      })!;
      const book = await f.create('schema:Book', { 'schema:wordCount': wordCount }, key);
      homes.add(partitionOf(routeOf(book)!));
      return book;
    };
    const missing = await createWithoutTag();
    const alsoMissing = await createWithoutTag();
    expect(homes.size).toBe(4);
    const mixed = [second, missing, alsoMissing, first];
    const mixedControl = await observe(async () => {
      const page = await source.preparePage(
        mixed.map((subject) => ({ subject, property, value: tag, proveAbsence: true })),
      );
      return { matches: await page.match(), current: await page.revalidate() };
    });
    const mixedOpening = await observe(async () => {
      const page = await prepare(mixed, true);
      expect(await page.revalidate()).toBe(true);
      return page;
    });
    expect(mixedControl.result).toEqual({ matches: [true, false, false, true], current: true });
    expect(mixedOpening.result.matches).toEqual(mixedControl.result.matches);
    expect(mixedOpening.reads.definitions).toBe(2);
    expect(mixedOpening.reads.keywordBases).toBe(2);
    expect(mixedOpening.reads.standaloneKeywordBases).toBe(0);
    expect(mixedOpening.reads.keywordMappingPage).toBe(2);
    expect(mixedOpening.reads.mappingSources).toBe(0);
    expect(mixedOpening.reads.subjectBatches).toBe(2);
    expect(mixedOpening.reads.ownerBatches).toBe(2);
    expect(mixedOpening.reads.selectedBatches).toBe(1);
    expect(mixedOpening.reads.cursorBatches).toBe(1);
    expect(mixedOpening.reads.progress).toBe(0);
    expect(mixedOpening.reads.checkouts).toBeLessThan(mixedControl.reads.checkouts);
    expect(mixedOpening.reads.all).toBeLessThan(mixedControl.reads.all);

    const { publicFilterSource } = await nativeProducer();
    const identitySource = publicFilterSource(f.config);
    const deadline = Date.now() + 30_000;
    const exactScope = (id: string) =>
      withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) => {
        const ordinary = await readIdentitySubjectScope(client, id);
        expect(await readIdentitySubjectScope(client, id, { coLocatedHomes: true })).toEqual(ordinary);
        return ordinary.state;
      });
    expect(await exactScope(tag)).toBe('ready');
    expect(await exactScope(newId(routeOf(tag)!))).toBe('missing');
    const observer = createActiveRelationReleaseObserver(f.db.pool, deadline);
    const openTerms = (minimum = 100_000, originals = mixed) =>
      identitySource.readPublicFilterSubjectIdentities!({
        subjects: originals,
        context: { deadline },
        meaning: f.meaning,
        inputLimit: originals.length,
        bookTerms: true,
        bookKeyword: { value: tag, wordCount: { unit: '1', gte: minimum } },
      });
    const take = (
      terms: Awaited<ReturnType<typeof openTerms>>,
      ids: readonly string[],
      closing = observer,
      takeDeadline = deadline,
      value = tag,
    ) => {
      if (terms.status !== 'observed' || !terms.bookTerms) throw new Error('Book terms were unavailable');
      return openingBookTermKeywordPage(
        terms.bookTerms,
        closing,
        source.prepareBookKeywords,
        ids,
        [value],
        takeDeadline,
      );
    };
    const cutoff = await observe(() => openTerms(100_002));
    expect(cutoff.reads.selected).toBe(0);
    expect(cutoff.reads.openingPackets).toBe(0);
    expect(take(cutoff.result, mixed)).toBeUndefined();
    const combined = await observe(() => openTerms());
    expect(combined.reads.checkouts).toBe(cutoff.reads.checkouts);
    expect(combined.reads.subjectBatches).toBe(0);
    expect(combined.reads.progress).toBe(0);
    expect(combined.reads.openingPackets).toBe(1);
    expect(combined.reads.cursors).toBe(0);
    expect(combined.reads.selected).toBe(0);
    expect(combined.reads.subjects).toBe(0);
    expect(take(combined.result, [first, missing, second, alsoMissing])?.matches).toEqual([true, false, true, false]);
    expect(take(combined.result, mixed.slice(1))).toBeUndefined();
    expect(take(combined.result, mixed, async () => observer())).toBeUndefined();
    expect(take(combined.result, mixed, observer, deadline + 1)).toBeUndefined();
    expect(take(combined.result, mixed, observer, deadline, newId(routeOf(tag)!))).toBeUndefined();
    const combinedPage = take(combined.result, mixed)!;
    const combinedClose = await observe(() => combinedPage.revalidate());
    expect(combinedClose.result).toBe(true);
    expect(combinedClose.reads.selected).toBe(1);
    expect(combinedClose.reads.selectedBatches).toBe(1);
    expect(combinedClose.reads.cursorBatches).toBe(1);
    const verifyOnSnapshot = (page: typeof combinedPage) =>
      withBoundedReadOnlyTransaction(f.db.pool, deadline, (client) => page.revalidateOnSnapshot!(client));
    const sameSnapshot = await observe(() => verifyOnSnapshot(combinedPage));
    expect(sameSnapshot.result).toBe(true);
    expect(sameSnapshot.reads.closingPackets).toBe(1);
    expect(sameSnapshot.reads.tag).toBe(0);
    expect(sameSnapshot.reads.closingHeaders).toBe(0);
    expect(sameSnapshot.reads.subjects).toBe(0);
    expect(sameSnapshot.reads.ownerBatches).toBe(0);
    expect(sameSnapshot.reads.selected).toBe(0);
    expect(sameSnapshot.reads.cursors).toBe(0);
    expect(sameSnapshot.reads.keywordBases).toBe(1);
    expect(sameSnapshot.reads.standaloneKeywordBases).toBe(0);
    expect(sameSnapshot.reads.mappingSources).toBe(0);

    const positive = take(await openTerms(100_000, [first]), [first])!;
    expect(positive.matches).toEqual([true]);
    const positiveClose = await observe(() => verifyOnSnapshot(positive));
    expect(positiveClose.result).toBe(true);
    expect(positiveClose.reads.closingPackets).toBe(1);
    expect(positiveClose.reads.selected).toBe(0);
    expect(positiveClose.reads.subjects).toBe(0);

    const borrowed = await observe(() =>
      withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) => {
        const { digest, head } = (await activeRelease(client))!;
        return combinedPage.revalidateOnSnapshot!(client, undefined, { digest, head });
      }),
    );
    expect(borrowed.result).toBe(true);
    // The first consumer read the pointer. The keyword close needs no second read.
    expect(borrowed.reads.definitions).toBe(sameSnapshot.reads.definitions);
    expect(borrowed.reads.selectedBatches).toBe(sameSnapshot.reads.selectedBatches);
    expect(borrowed.reads.cursorBatches).toBe(sameSnapshot.reads.cursorBatches);
    await withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) => {
      const { digest, head } = (await activeRelease(client))!;
      expect(await combinedPage.revalidateOnSnapshot!(client, undefined, { digest, head: head + 1 })).toBe(false);
    });

    const filtered = await f.create('schema:Book', {
      'schema:wordCount': [statement('schema:wordCount', { amount: '+99999', unit: '1' })],
    });
    const raw = [...mixed, filtered];
    const rawOpening = await openTerms(100_000, raw);
    const rawPage = take(rawOpening, mixed)!;
    expect(rawPage.matches).toEqual([true, false, false, true]);
    if (rawOpening.status !== 'observed' || !rawOpening.bookTerms) throw new Error('Book terms were unavailable');
    const positions = new Map(
      [...rawOpening.bookTerms].map(([partition, snapshot]) => [
        partition,
        {
          position: snapshot.position,
          epoch: snapshot.epoch!,
        },
      ]),
    );
    const anchorsOnSnapshot = subjectSource(f.db.pool, f.config.routeKey).readBookAnchorsOnSnapshot!;
    const sharedAnchors = await observe(() =>
      withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) => {
        const expected = await anchorsOnSnapshot(client, raw, deadline, positions);
        let verified = false;
        const current = await rawPage.revalidateOnSnapshot!(client, {
          originals: raw,
          positions,
          async verify(current) {
            expect(current).toEqual(expected);
            expect(current?.get(partitionOf(routeOf(filtered)!))?.subjects.some(({ id }) => id === filtered)).toBe(
              true,
            );
            verified = true;
          },
        });
        expect(verified).toBe(true);
        return current;
      }),
    );
    expect(sharedAnchors.result).toBe(true);
    expect(sharedAnchors.reads.closingPackets).toBe(1);
    expect(sharedAnchors.reads.closingHeaders).toBe(0);

    const filteredHome = partitionOf(routeOf(filtered)!);
    const stalePositions = new Map(positions);
    stalePositions.set(filteredHome, {
      ...positions.get(filteredHome)!,
      epoch: positions.get(filteredHome)!.epoch + 1,
    });
    await withBoundedReadOnlyTransaction(f.db.pool, deadline, async (client) => {
      let fellBack = false;
      expect(
        await rawPage.revalidateOnSnapshot!(client, {
          originals: raw,
          positions: stalePositions,
          async verify(current) {
            expect(current).toBeUndefined();
            fellBack = true;
          },
        }),
      ).toBe(true);
      expect(fellBack).toBe(true);
    });

    const missingRoute = routeOf(missing)!;
    const [missingSubject] = await readRelationSubjects.run(f.db.admin, {
      partition_no: partitionOf(missingRoute),
      routes: [missingRoute],
      subject_ids: [missing],
    });
    const staleCursor = newId(missingRoute);
    await f.db.admin.query(
      `INSERT INTO semantic.search_relation_probe (route,subject_id,property,value,revision,after_slot,after_candidate)
       VALUES ($1,$2,$3,$4,$5,$6,$6)`,
      [missingRoute, missing, property, tag, missingSubject!.current_revision, staleCursor],
    );
    const incomplete = await observe(() => openTerms());
    expect(take(incomplete.result, mixed)).toBeUndefined();
    expect(incomplete.reads.progress).toBe(0);
    const reset = await observe(() => prepare(mixed, true));
    expect(reset.result.matches).toEqual(mixedControl.result.matches);
    expect(reset.reads.progress).toBe(1);
    expect(await reset.result.revalidate()).toBe(true);

    await adoptTag(missing);
    expect(await mixedOpening.result.revalidate()).toBe(false);
    expect(await combinedPage.revalidate()).toBe(false);
    expect(await verifyOnSnapshot(combinedPage)).toBe(false);
    expect((await prepare(mixed, true)).matches).toEqual([true, true, false, true]);

    const searchSource = subjectSource(f.db.pool, f.config.routeKey);
    const terms = (await searchSource.readBookFilterCandidates!([first, second]))!;
    const hits = [first, second].map((id) => {
      const partition = partitionOf(routeOf(id)!);
      const row = terms.get(partition)!.subjects.find((subject) => subject.id === id)!;
      return { id, partition, securityRevision: row.securityRevision, matched: [] };
    });
    const runSearch = (pool = f.db.pool, wrapObserver = false, afterEvidence?: () => Promise<void>) => {
      const deadline = Date.now() + 15_000;
      const observer = createActiveRelationReleaseObserver(pool, deadline);
      const current = afterEvidence
        ? {
            ...searchSource,
            async prepareBookKeywords(...input: Parameters<NonNullable<typeof searchSource.prepareBookKeywords>>) {
              const page = await searchSource.prepareBookKeywords!(...input);
              return {
                ...page,
                async revalidateBeforeReleaseCheck(
                  ...args: Parameters<NonNullable<typeof page.revalidateBeforeReleaseCheck>>
                ) {
                  const current = await page.revalidateBeforeReleaseCheck!(...args);
                  if (current) await afterEvidence();
                  return current;
                },
              };
            },
          }
        : searchSource;
      return checkHits(current, hits, new Map(), {
        filter: {
          and: [
            { type: { in: ['schema:Book'] } },
            { statement: { property, in: [tag] } },
            { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
          ],
        },
        relationProperties: [property],
        allowDefiniteRelationNonmatches: true,
        candidateTermsDeadline: deadline,
        currentTextBatch: async (subjects) => subjects.map(() => true),
        observeRelationRelease: wrapObserver ? () => observer() : observer,
      });
    };
    const independent = await observe(() => runSearch(f.db.pool, true));
    const shared = await observe(() => runSearch());
    expect(shared.result.passed.map(({ hit }) => hit.id)).toEqual([first, second]);
    expect(shared.result).toEqual(independent.result);
    expect(independent.reads.definitions - shared.reads.definitions).toBe(1);
    expect(independent.reads.checkouts - shared.reads.checkouts).toBe(1);
    const otherPool = createPool(f.db.pool.options.connectionString!);
    try {
      const foreign = await observe(() => runSearch(otherPool));
      expect(foreign.result).toEqual(independent.result);
      expect(foreign.reads.definitions).toBe(independent.reads.definitions);
      expect(foreign.reads.checkouts).toBe(independent.reads.checkouts);
    } finally {
      await otherPool.end();
    }

    const retained = await prepare([first, second], true);
    expect(retained.matches).toEqual([true, true]);
    const disclose = (current: boolean) =>
      f.db.admin.query(
        `INSERT INTO semantic.statement_disclosure
           (route, subject_id, candidate_id, target_id, property, disclosed, source_order_key, target_order_key)
         VALUES ($1,$2,$3,$4,$5,$6,'','')
         ON CONFLICT (route,candidate_id) DO UPDATE SET disclosed=EXCLUDED.disclosed`,
        [routeOf(second), second, candidate, tag, property, current],
      );
    const positiveSecond = take(await openTerms(100_000, [second]), [second])!;
    expect(positiveSecond.matches).toEqual([true]);
    await disclose(false);
    expect(await retained.revalidate()).toBe(false);
    expect(await verifyOnSnapshot(positiveSecond)).toBe(false);
    const withheld = await observe(async () => (await prepare([first, second], true)).matches);
    expect(withheld.result).toEqual([true, 'not_proven']);
    expect(withheld.reads.progress).toBe(1);
    await disclose(true);
    expect(await retained.revalidate()).toBe(false);
    const reactivated = await prepare([first, second], true);
    expect(reactivated.matches).toEqual([true, true]);
    expect(await reactivated.revalidate()).toBe(true);

    await disclose(false);
    const stillWithheld = await observe(async () => (await prepare([first, second], true)).matches);
    expect(stillWithheld.result).toEqual([true, 'not_proven']);
    expect(stillWithheld.reads.progress).toBe(0);
    await disclose(true);

    const original = (await activeRelease(f.db.pool))!;
    const alternate = {
      ...original.release,
      catalogue: { id: 'https://example.test/public-filter', version: '3' },
    };
    const beforeActivation = take(await openTerms(), mixed)!;
    expect(beforeActivation.matches).toEqual([true, true, false, true]);
    const digest = releaseDigest(alternate);
    await f.post('/v1/definitions/releases', { release: alternate });
    const changed = await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: original.head });
    await f.post(`/v1/definitions/releases/${original.digest}:activate`, { expected_head: changed.head });
    expect(await reactivated.revalidate()).toBe(false);
    expect(await beforeActivation.revalidate()).toBe(false);
    expect(await verifyOnSnapshot(beforeActivation)).toBe(false);
    let changedAfterEvidence = false;
    const final = await runSearch(f.db.pool, false, async () => {
      const current = (await activeRelease(f.db.pool))!;
      const moved = await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: current.head });
      await f.post(`/v1/definitions/releases/${original.digest}:activate`, { expected_head: moved.head });
      changedAfterEvidence = true;
    });
    expect(changedAfterEvidence).toBe(true);
    expect(final).toMatchObject({ passed: [], relationRejected: true });

    const beforeHiddenTag = await prepare([first, second, alsoMissing], true);
    expect(beforeHiddenTag.matches).toEqual([true, true, false]);
    const nativeBeforeHiddenTag = take(await openTerms(), mixed)!;
    expect(nativeBeforeHiddenTag.matches).toEqual([true, true, false, true]);
    await f.post(`/v1/subjects/${tag}:hide`, { reason: 'Withdraw the shared Book keyword target' });
    expect(await exactScope(tag)).toBe('missing');
    expect(await beforeHiddenTag.revalidate()).toBe(false);
    expect(await nativeBeforeHiddenTag.revalidate()).toBe(false);
    expect(await verifyOnSnapshot(nativeBeforeHiddenTag)).toBe(false);
    await f.post(`/v1/subjects/${tag}:restore`, { reason: 'Restore the shared Book keyword target' });
    expect(await beforeHiddenTag.revalidate()).toBe(false);
    expect((await prepare()).matches).toEqual([true, true]);

    const secondKey = [routeOf(second), second];
    await f.db.admin.query(
      `UPDATE semantic.search_selection_state SET ready=false,phase='adoptions',
        after_slot='ffffffff-ffff-4fff-8000-ffffffffffff',after_seq=2147483647
        WHERE (route,subject_id)=($1,$2)`,
      secondKey,
    );
    const repaired = await observe(async () => {
      const page = await prepare([first, second], true);
      return { matches: page.matches, current: await page.revalidate() };
    });
    expect(repaired.reads.rebuild).toBe(1);
    expect(repaired.reads.progress).toBe(0);
    expect(repaired.result).toEqual({ matches: ['not_proven', 'not_proven'], current: false });
    const selection = await f.db.admin.query(
      'SELECT ready FROM semantic.search_selection_state WHERE (route,subject_id)=($1,$2)',
      secondKey,
    );
    expect(selection.rows).toEqual([{ ready: true }]);
    expect((await prepare()).matches).toEqual([true, true]);
  } finally {
    await f.close();
  }
});

test('native public Subject identity batches retain the same anchors without creating projection builds', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ bookSearchFacets: true });
  try {
    const tag = await f.create('skos:Concept');
    const subjects = [
      await f.create('schema:Book', {
        'schema:keywords': [statement('schema:keywords', tag)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+100001', unit: '1' })],
      }),
      await f.create('schema:Person'),
    ];
    const source = publicFilterSource(f.config);
    const read = (ids: readonly string[], meaning = f.meaning) =>
      source.readPublicFilterSubjectIdentities!({
        subjects: ids,
        context: readContext(),
        meaning,
        inputLimit: 16,
      });
    const identities = await read(subjects);
    expect(identities.status).toBe('observed');
    if (identities.status !== 'observed') throw new Error('Subject identities were unavailable');
    expect(identities.cost.frontierWrites).toBe(0);
    expect(identities.cost.inputKeys).toBe(2);
    const digest = f.meaning.digest;
    const retained = await readRelease(f.db.pool, digest);
    if (!retained) throw new Error('The installed projection release is missing');
    expect((await read(subjects, { digest, release: retained })).status).toBe('observed');
    const copied = structuredClone(retained);
    expect((await read(subjects, { digest, release: copied })).status).toBe('observed');
    delete copied.types['schema:Book'];
    await expect(read(subjects, { digest, release: copied })).rejects.toThrow('Invalid native public identity request');
    await expect(read(subjects, { digest: 'sha256:' + '0'.repeat(64), release: retained })).rejects.toThrow(
      'Invalid native public identity request',
    );
    const builds = await f.db.pool.query(
      'SELECT 1 FROM semantic.public_filter_projection_build WHERE subject_id=ANY($1::uuid[])',
      [subjects],
    );
    expect(builds.rows).toHaveLength(0);
    const expected = [];
    for (const subject of subjects) {
      const page = await source.readPublicFilterProjectionPage({
        subject,
        meaning: f.meaning,
        context: readContext(),
        inputLimit: 16,
        frontier: null,
      });
      expect(page.status).toBe('complete');
      if (page.status !== 'complete') throw new Error('The native projection did not complete');
      if (subject === subjects[0])
        expect(page.records.map(({ statement }) => statement.property.id)).toEqual(
          expect.arrayContaining(['schema:keywords', 'schema:wordCount']),
        );
      const { terminal, partition, securityRevision, currentRelease } = page.source;
      expected.push({ subject, terminal, partition, securityRevision, currentRelease });
    }
    expect(identities.rows).toEqual(expected);
    const calls: string[] = [];
    const windows = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _values, dispatch) {
          calls.push(sql);
          return dispatch();
        },
      },
      () =>
        source.readPublicFilterSubjectIdentityWindows!(
          [subjects.toReversed(), [subjects[0]!, newId(160)]].map((ids) => ({
            subjects: ids,
            context: readContext(),
            meaning: f.meaning,
            inputLimit: ids.length,
          })),
        ),
    );
    expect(windows.map((window) => window.status)).toEqual(['observed', 'unready']);
    expect(windows[0]?.status === 'observed' && windows[0].rows).toEqual(expected.toReversed());
    expect(windows.reduce((n, window) => n + window.cost.inputKeys, 0)).toBe(3);
    expect(calls.filter((sql) => sql === identityPoints.sql)).toHaveLength(1);
    expect(calls.filter((sql) => sql === identityFloors.sql)).toHaveLength(1);
    expect(calls.filter((sql) => sql === anonymousPermissionRead['~standard'].query.text)).toHaveLength(1);
    const original = subjects[0]!;
    // The audit fixture wraps the decision handle to count permission calls.
    // Use the installed native handle for this packet's snapshot assertions.
    const access = f.nativeAccess();
    expect(nativePolicyCatalogueForAccess(access)?.actionByName['subject:read']?.resourceTypes).toContain(
      'semantic.subject',
    );
    const native = publicFilterSource({ ...f.config, access });
    const termsRead: string[] = [];
    const termsContext = { deadline: Date.now() + 15_000 };
    const withTerms = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          termsRead.push(sql);
          return dispatch();
        },
      },
      () =>
        native.readPublicFilterSubjectIdentities!({
          subjects: [original],
          context: termsContext,
          meaning: { digest, release: retained },
          inputLimit: 1,
          bookTerms: true,
        }),
    );
    expect(withTerms.status).toBe('observed');
    if (withTerms.status !== 'observed') throw new Error('Book identity terms were unavailable');
    expect(withTerms.rows).toEqual(expected.slice(0, 1));
    expect([...withTerms.bookTerms!.values()].flatMap(({ subjects }) => subjects)).toMatchObject([
      {
        id: original,
        type: 'schema:Book',
        statements: [
          {
            property: 'schema:wordCount',
            facet: { kind: 'quantity', amount: '100001', indexedAmount: 100001, unit: '1' },
          },
        ],
      },
    ]);
    expect(termsRead.filter((sql) => sql === identityPoints.sql)).toHaveLength(1);
    expect(termsRead.filter((sql) => sql.includes("set_config('enable_seqscan','off',true)"))).toHaveLength(1);
    expect(termsRead).not.toContain(installedFloors.sql);
    expect(termsRead).not.toContain(identityFloors.sql);
    expect(termsRead).not.toContain(anonymousPermissionRead['~standard'].query.text);
    expect(termsRead).not.toContain('SET LOCAL enable_seqscan = off');
    expect(termsRead.filter((sql) => sql === bookContent.sql)).toHaveLength(1);
    expect(termsRead).not.toContain(bookTerms.sql);
    expect(termsRead).not.toContain(bookStatements.sql);
    expect(termsRead.filter((sql) => sql === releaseBodies.sql)).toHaveLength(0);
    expect(termsRead.filter((sql) => sql.includes('FROM semantic.definition_activation'))).toEqual([
      identityPoints.sql,
    ]);
    const identityRead = termsRead.indexOf(identityPoints.sql);
    const statementRead = termsRead.indexOf(bookContent.sql);
    expect(identityRead).toBeLessThan(statementRead);
    expect(termsRead.slice(identityRead, statementRead).some((sql) => /^(?:BEGIN|COMMIT|ROLLBACK)\b/.test(sql))).toBe(
      false,
    );
    expect(withTerms.cost.inputKeys).toBe(1);
    const separateReads: string[] = [];
    const separate = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          separateReads.push(sql);
          return dispatch();
        },
      },
      async () => {
        const identity = await read([original], { digest, release: retained });
        expect(identity.status === 'observed' && identity.rows).toEqual(withTerms.rows);
        return searchCandidatePage(f.db.pool, f.config.routeKey, async () => {
          throw new Error('The control must use a ready selection');
        }).readBookFilterCandidates([original], termsContext.deadline);
      },
    );
    expect(withTerms.bookTerms).toEqual(separate);
    expect(separateReads.filter((sql) => sql === candidateAnchors.sql)).toHaveLength(1);
    expect(termsRead.filter((sql) => sql === candidateAnchors.sql)).toHaveLength(0);

    const terms = withTerms.bookTerms!;
    const candidate: DiscoveryEngineHit = {
      key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(original)!, id: original },
      sourcePosition: String(terms.get(expected[0]!.partition)!.position),
      revision: expected[0]!.securityRevision,
      index: 'books-discovery-g1',
      matched: [],
      sort: [1, original],
    };
    const unexpected = async () => {
      throw new Error('Unexpected Account candidate');
    };
    const registry = createDiscoveryRegistry({
      release: retained,
      semantic: {
        source: subjectSource(f.db.pool, f.config.routeKey),
        async hydrate(ids) {
          return new Map(
            ids.map((id) => [
              id,
              { id, type: 'schema:Book', types: ['schema:Book'], creativeWork: true, label: null, cover: null },
            ]),
          );
        },
        icons: Object.fromEntries(Object.keys(retained.types).map((kind) => [kind, 'catalogue'])),
      },
      accounts: {
        source: { read: unexpected, page: unexpected, count: unexpected },
        hydrate: unexpected,
        labels: { en: 'Accounts' },
        icon: 'account',
      },
    });
    const filter: DiscoveryFilterDocument = {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [tag] } },
        { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100000 } } },
      ],
    };
    const observeRelease = createActiveRelationReleaseObserver(f.db.pool, termsContext.deadline);
    const ranked = (initialBookTerms: typeof terms, afterText?: () => Promise<void>) => {
      const work = { checkouts: 0, contentReads: 0 };
      const result = withQueryAccounting(
        {
          connection(dispatch) {
            work.checkouts++;
            return dispatch();
          },
          query(sql, _values, dispatch) {
            if (sql === bookContent.sql) work.contentReads++;
            return dispatch();
          },
        },
        () =>
          currentDiscoveryCandidates(registry, [candidate], filter, retained, {
            ...termsContext,
            actor: { kind: 'anonymous' },
            access: f.config.access,
            allowDefiniteRelationNonmatches: true,
            initialBookTerms,
            textQuery: parseText('Native public filter'),
            currentTextMatches: async () => true,
            currentBookTextBatch: async (subjects) => {
              await afterText?.();
              return subjects.map(() => true);
            },
            observeRelationRelease: observeRelease,
          }),
      );
      return { result, work };
    };
    const independent = ranked(new Map(terms));
    const independentResult = await independent.result;
    expect([...independentResult.keys()]).toEqual([candidate]);
    const shared = ranked(terms);
    expect(await shared.result).toEqual(independentResult);
    expect(shared.work.checkouts).toBe(independent.work.checkouts);
    expect(independent.work.contentReads).toBe(0);
    expect(shared.work.contentReads).toBe(1);

    const alternate = { ...retained, catalogue: { id: 'https://example.test/public-filter', version: '2' } };
    const alternateDigest = releaseDigest(alternate);
    await f.post('/v1/definitions/releases', { release: alternate });
    let restored = false;
    const changedRelease = ranked(terms, () =>
      withoutQueryAccounting(async () => {
        const before = (await activeRelease(f.db.pool))!;
        const moved = await f.post(`/v1/definitions/releases/${alternateDigest}:activate`, {
          expected_head: before.head,
        });
        await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: moved.head });
        restored = true;
      }),
    );
    await expect(changedRelease.result).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(restored).toBe(true);

    let callbackHead: number | undefined;
    const changeBeforeIdentity = publicFilterSource({
      ...f.config,
      access: {
        ...f.config.access,
        async prepareReadDecisions(input) {
          const before = (await activeRelease(f.db.pool))!;
          const moved = await f.post(`/v1/definitions/releases/${alternateDigest}:activate`, {
            expected_head: before.head,
          });
          const current = await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: moved.head });
          callbackHead = current.head;
          return f.config.access.prepareReadDecisions!(input);
        },
      },
    });
    const freshContext = readContext();
    const afterPreparation = await changeBeforeIdentity.readPublicFilterSubjectIdentities!({
      subjects: [original],
      context: freshContext,
      meaning: { digest, release: retained },
      inputLimit: 1,
      bookTerms: true,
    });
    expect(afterPreparation.status).toBe('observed');
    if (afterPreparation.status !== 'observed' || !afterPreparation.bookTerms)
      throw new Error('The current identity snapshot must own the Book terms');
    expect(callbackHead).toBeDefined();
    const freshObserver = createActiveRelationReleaseObserver(f.db.pool, freshContext.deadline);
    expect(
      openingBookTermObservation(afterPreparation.bookTerms, freshObserver, freshContext.deadline)?.release,
    ).toMatchObject({
      digest,
      head: callbackHead,
    });

    const current = (await activeRelease(f.db.pool))!;
    const successor = await f.post(`/v1/definitions/releases/${alternateDigest}:activate`, {
      expected_head: current.head,
    });
    const mismatchedReads: string[] = [];
    const mismatched = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          mismatchedReads.push(sql);
          return dispatch();
        },
      },
      () =>
        source.readPublicFilterSubjectIdentities!({
          subjects: [original],
          context: readContext(),
          meaning: { digest, release: retained },
          inputLimit: 1,
          bookTerms: true,
        }),
    );
    expect(mismatched).toMatchObject({ status: 'observed', rows: expected.slice(0, 1), bookTerms: null });
    expect(mismatchedReads.filter((sql) => sql.includes('FROM semantic.definition_activation'))).toEqual([
      identityPoints.sql,
    ]);
    expect(mismatchedReads).not.toContain(bookStatements.sql);
    expect(mismatchedReads).not.toContain(bookContent.sql);
    const historical = await f.create('schema:Book', {
      'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
    });
    await f.post(`/v1/definitions/releases/${digest}:activate`, { expected_head: successor.head });
    const releaseInputs: (readonly unknown[])[] = [];
    const mixed = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, values, dispatch) {
          if (sql === releaseBodies.sql) releaseInputs.push(values);
          return dispatch();
        },
      },
      () =>
        searchCandidatePage(f.db.pool, f.config.routeKey, async () => {
          throw new Error('The mixed release control must use a ready selection');
        }).readBookFilterCandidates([original, historical]),
    );
    const currentById = new Map(
      [...(mixed?.values() ?? [])].flatMap(({ subjects }) => subjects.map((subject) => [subject.id, subject] as const)),
    );
    expect(currentById.get(original)?.statements).toMatchObject([
      { property: 'schema:wordCount', facet: { kind: 'quantity', amount: '100001', indexedAmount: 100001, unit: '1' } },
    ]);
    expect(currentById.get(historical)?.statements).toMatchObject([
      { property: 'schema:wordCount', facet: { kind: 'quantity', amount: '100002', indexedAmount: 100002, unit: '1' } },
    ]);
    expect(releaseInputs).toEqual([
      releaseBodies['~standard'].query.encode({
        digests: [alternateDigest],
        missing: [],
        require_active_home: false,
      }),
    ]);

    let prepared = 0;
    const changed = publicFilterSource({
      ...f.config,
      access: {
        ...f.config.access,
        async prepareReadDecisions(input) {
          prepared++;
          await withoutQueryAccounting(() =>
            f.post(`/v1/subjects/${original}:hide`, { reason: 'Reduce the original after its visibility floor' }),
          );
          return f.config.access.prepareReadDecisions!(input);
        },
      },
    });
    const phases: string[] = [];
    const reduced = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          phases.push(sql);
          return dispatch();
        },
      },
      () =>
        changed.readPublicFilterSubjectIdentities!({
          subjects: [original],
          context: readContext(),
          meaning: { digest, release: retained },
          inputLimit: 1,
        }),
    );
    expect(prepared).toBe(1);
    expect(phases.filter((sql) => sql === installedFloors.sql)).toHaveLength(1);
    expect(phases.filter((sql) => sql === identityFloors.sql)).toHaveLength(0);
    expect(phases.filter((sql) => sql === identityPoints.sql)).toHaveLength(1);
    expect(phases.filter((sql) => sql === anonymousPermissionRead['~standard'].query.text)).toHaveLength(0);
    expect(reduced.status).toBe('observed');
    if (reduced.status === 'observed') {
      expect(reduced.rows.map((row) => row.subject)).toEqual([original]);
      expect(reduced.rows[0]!.securityRevision).not.toBe(identities.rows[0]!.securityRevision);
    }
    await withConnection(f.db.admin, async (writer) => {
      await writer.query('BEGIN');
      try {
        await writer.query('LOCK TABLE semantic.subject IN ACCESS EXCLUSIVE MODE');
        const blocked = await source.readPublicFilterSubjectIdentities!({
          subjects: [original],
          context: { deadline: Date.now() + 300 },
          meaning: { digest, release: retained },
          inputLimit: 1,
        });
        expect(blocked.status).toBe('unavailable');
        expect(blocked.cost).toMatchObject({ inputKeys: 1, accessPoints: 1, dependencyPoints: 1 });
      } finally {
        await writer.query('ROLLBACK');
      }
    });
  } finally {
    await f.close();
  }
}, 60_000);

test('concurrent first pages for one Book complete across a native serialization conflict', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const subject = await f.create('schema:Book');
    const source = publicFilterSource(f.config);
    const context = readContext();
    const read = () =>
      source.readPublicFilterProjectionPage({
        context,
        subject,
        meaning: f.meaning,
        inputLimit: 16,
        frontier: null,
      });
    const snapshots = Promise.withResolvers<void>();
    let attempts = 0;
    let conflicts = 0;
    const pages = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _values, dispatch) {
          try {
            const result = await dispatch();
            if (sql === prepareProjectionBuildSql) {
              if (++attempts === 2) snapshots.resolve();
              await snapshots.promise;
            }
            return result;
          } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === '40001') conflicts++;
            throw error;
          }
        },
      },
      () => Promise.all([read(), read()]),
    );
    expect(conflicts).toBe(1);
    expect(attempts).toBe(3);
    for (const page of pages) {
      expect(page.status).toBe('complete');
      if (page.status === 'complete') expect(page.source.subject).toBe(subject);
    }
  } finally {
    await f.close();
  }
}, 60_000);

test('a private population resumes the signed projection for the same pending candidate', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const authors = [];
    for (let i = 0; i < 8; i++) authors.push(await f.create());
    const subject = await f.create('schema:Book', {
      'schema:author': authors.map((author) => statement('schema:author', author)),
    });
    const request = () => ({ subject, meaning: f.meaning, context: readContext(), inputLimit: 4 });
    let progress = await readPopulationProjection(publicFilterSource(f.config), request(), 1117);
    if (!progress?.next) throw new Error(`Expected a partial native projection, got ${progress?.page.status}`);
    const original = progress.next;
    expect(await readPopulationProjection(publicFilterSource(f.config), request(), 1118, original)).toBeNull();
    expect(
      await readPopulationProjection(
        publicFilterSource(f.config),
        { ...request(), subject: authors[0]! },
        1117,
        original,
      ),
    ).toBeNull();
    const changed = await readPopulationProjection(publicFilterSource(f.config), request(), 1117, {
      ...original,
      frontier: { ...original.frontier, continuation: original.frontier.continuation + 'x' },
    });
    expect(changed?.page.status).toBe('changed');
    expect(changed?.next).toBeUndefined();
    for (let i = 0; progress?.next; i++) {
      if (i >= 64) throw new Error('Original bounded projection did not complete');
      progress = await readPopulationProjection(
        publicFilterSource(f.config),
        request(),
        1117,
        structuredClone(progress.next),
      );
    }
    expect(progress?.page).toMatchObject({ status: 'complete', source: { subject } });
  } finally {
    await f.close();
  }
}, 120_000);

test('native complete selected public facet projection retains bounded frontier exact statement associations and current dependencies', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    let source = publicFilterSource(f.config);
    const targets: string[] = [];
    // Genuine native subjects and selected compact facts; no seeded truth/hints/projection rows.
    for (let index = 0; index < 300; index++) targets.push(await f.create());
    const [left, right, otherLeft, otherRight] = await Promise.all(
      Array.from({ length: 4 }, () => f.create('skos:Concept')),
    );
    const statements = {
      'schema:author': targets.map((target, index) =>
        statement(
          'schema:author',
          target,
          index === 0
            ? [snak('ex:left', left), snak('ex:right', otherRight)]
            : index === 1
              ? [snak('ex:left', otherLeft), snak('ex:right', right)]
              : [],
        ),
      ),
      'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
    };
    const item = { type: 'schema:Book', labels: { en: 'Native public filter' }, statements };
    const key = 'native-complete-public-facet';
    const oversized = await f.call('/v1/subjects', item, key);
    expect(oversized.status).toBe(400);
    expect(oversized.body).toMatchObject({ code: 'invalid_request', errors: [{ pointer: '', code: 'out_of_range' }] });
    // The first slot stays compact until the expansion assertion below. The rest
    // are selected through ordinary editorial writes within each receipt's bound.
    const compact = 180;
    const subject = await f.create(
      'schema:Book',
      { ...statements, 'schema:author': statements['schema:author'].slice(0, compact) },
      key,
    );
    for (const target of targets.slice(compact)) {
      const candidate = await f.propose(subject, target);
      await f.post(`/v1/subjects/${subject}/candidates/${candidate}:accept`, {
        context: GLOBAL_CONTEXT,
        expected_head: null,
      });
      await f.post(`/v1/subjects/${subject}:adopt`, {
        context: GLOBAL_CONTEXT,
        property: 'schema:author',
        target,
        mode: 'replace',
        selection: [{ candidate, rank: 'normal' }],
        expected_head: null,
      });
    }
    const first = await capturedStep(f.db, () =>
      source.readPublicFilterProjectionPage({
        context: readContext(),
        subject,
        meaning: f.meaning,
        inputLimit: 16,
        frontier: null,
      }),
    );
    expect(first.status).toBe('progress');
    if (first.status !== 'progress') throw new Error('High-degree source must retain its bounded frontier');
    expect(first.cost.inputKeys).toBeLessThanOrEqual(16);
    const saved = { ...first.frontier };
    // New producer object has no process-local build state; replay cannot skip or duplicate identities.
    source = publicFilterSource(f.config);
    const replay = await source.readPublicFilterProjectionPage({
      context: readContext(),
      subject,
      meaning: f.meaning,
      inputLimit: 16,
      frontier: saved,
    });
    const replayAgain = await publicFilterSource(f.config).readPublicFilterProjectionPage({
      context: readContext(),
      subject,
      meaning: f.meaning,
      inputLimit: 16,
      frontier: saved,
    });
    expect(replayAgain).toEqual(replay);
    const tail = await complete(f, source, subject, saved);
    const records = [...first.records, ...tail.records];
    const authors = records.filter((record) => indexed(record).property === 'schema:author');
    expect(authors.map((record) => indexed(record).value).sort()).toEqual([...targets].sort());
    expect(new Set(authors.map((record) => record.candidate)).size).toBe(300);
    expect(
      records.some((record) => indexed(record).property === 'schema:inLanguage' && indexed(record).value === 'ja'),
    ).toBe(true);
    for (const record of records) {
      expect(record.subject).toBe(subject);
      expect(record.candidate).toBe(record.statement.id);
      expect(record.release).toBe(record.statement.rezics.release);
      expect(record.statement.rank).toBe(record.rank);
      expect(record.dependencies).toContainEqual({
        kind: 'subject',
        route: (await import('../../src/route/route.ts')).routeOf(subject)!,
        subject,
      });
      expect(
        record.dependencies.some(
          (dependency) => dependency.kind === 'selection' && dependency.candidate === record.candidate,
        ),
      ).toBe(true);
    }
    expect(
      holdsCurrentStatements(
        authors.map((record) => indexed(record)),
        {
          facet: 'statement',
          property: 'schema:author',
          values: [targets[0]!, targets[1]!],
          qualifiers: [
            { property: 'ex:left', in: [left!] },
            { property: 'ex:right', in: [right!] },
          ],
        },
      ),
    ).toBe(false);
    expect(tail.inputKeys + first.cost.inputKeys, 'No all-history/whole-degree reread per step').toBeLessThanOrEqual(
      2 * records.length + 32,
    );

    // Expansion through real propose/accept/adopt preserves the selected compact value and identity.
    const pending = await f.propose(subject, targets[0]!);
    await f.post(`/v1/subjects/${subject}/candidates/${pending}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    const expanded = await complete(f, source, subject);
    expect(expanded.records.map((record) => [record.candidate, indexed(record)])).toEqual(
      records.map((record) => [record.candidate, indexed(record)]),
    );
    await f.post(`/v1/subjects/${subject}:adopt`, {
      context: GLOBAL_CONTEXT,
      property: 'schema:author',
      target: targets[0],
      mode: 'replace',
      selection: [{ candidate: pending, rank: 'preferred' }],
      expected_head: 1,
    });
    expect((await complete(f, source, subject)).records.find((record) => record.candidate === pending)?.rank).toBe(
      'preferred',
    );

    // Old immutable accepted meaning remains usable after activating another release.
    const releaseB = structuredClone(f.meaning.release);
    releaseB.catalogue.version = '2';
    const digestB = releaseDigest(releaseB);
    await f.post('/v1/definitions/releases', { release: releaseB });
    const { activeRelease } = await import('../../src/semantic/definitions.ts');
    await f.post(`/v1/definitions/releases/${digestB}:activate`, {
      expected_head: (await activeRelease(f.db.pool))!.head,
    });
    expect((await complete(f, source, subject)).page.source.currentRelease).toBe(f.meaning.digest);

    const start = await source.readPublicFilterProjectionPage({
      context: readContext(),
      subject,
      meaning: f.meaning,
      inputLimit: 16,
      frontier: null,
    });
    expect(start.status).toBe('progress');
    if (start.status !== 'progress') throw new Error('Expected retained build');
    await f.post(`/v1/subjects/${subject}/candidates/${pending}:hide`, { reason: 'Selection privacy reduction' });
    const changed = await source.readPublicFilterProjectionPage({
      context: readContext(),
      subject,
      meaning: f.meaning,
      inputLimit: 16,
      frontier: start.frontier,
    });
    expect(['changed', 'unready']).toContain(changed.status);
    expect((await complete(f, source, subject)).records.some((record) => record.candidate === pending)).toBe(false);

    // Hide the long prefix: later surviving selected fact must still be reached, even past 32 witnesses.
    const survivingAuthors = (await complete(f, source, subject)).records.filter(
      (record) => indexed(record).property === 'schema:author',
    );
    const survivor = indexed(survivingAuthors.at(-1)!).value;
    for (const record of survivingAuthors.slice(0, -1))
      await f.post(`/v1/subjects/${indexed(record).value}:hide`, { reason: 'Hidden native key prefix' });
    expect(
      (await complete(f, source, subject)).records
        .filter((record) => indexed(record).property === 'schema:author')
        .map((record) => indexed(record).value),
    ).toEqual([survivor]);
    await f.post(`/v1/subjects/${survivor}:hide`, { reason: 'Last foreign target reduced' });
    const actor = await f.config.access.authenticate(f.real.bearer('editor'), {
      pool: f.db.pool,
      deadline: Date.now() + 2000,
    });
    const hidden = await readStatementAs(f.db.pool, f.config.access, actor, Date.now() + 2000, () =>
      complete(f, source, subject),
    );
    expect(hidden.records.filter((record) => indexed(record).property === 'schema:author')).toEqual([]);
    expect(hidden.page.status).toBe('complete');
    // Retain internal reverse routing even when public foreign values are all withheld.
    for (const record of survivingAuthors) {
      expect(
        hidden.repairLocators.some(
          (locator) =>
            locator.subject === subject &&
            locator.property === 'schema:author' &&
            locator.candidate === record.candidate,
        ),
      ).toBe(true);
    }

    const absent = await f.create('schema:Book');
    expect((await complete(f, source, absent)).records).toEqual([]);
    const witnessTarget = await f.create();
    const witnessKeys: string[] = [];
    for (let index = 0; index < 40; index++) witnessKeys.push(await f.create('skos:Concept'));
    const witnesses = await f.create('schema:Book', {
      'ex:credit': witnessKeys.map((key) => statement('ex:credit', witnessTarget, [snak('ex:left', key)])),
    });
    const allWitnesses = (await complete(f, source, witnesses)).records.filter(
      (record) => indexed(record).property === 'ex:credit',
    );
    expect(allWitnesses).toHaveLength(40);
    const lastWitness = allWitnesses.at(-1)!;
    for (const record of allWitnesses.slice(0, -1))
      await f.post(`/v1/subjects/${indexed(record).qualifiers![0]!.value}:hide`, {
        reason: 'Hidden qualifier witness prefix',
      });
    const later = (await complete(f, source, witnesses)).records.filter(
      (record) => indexed(record).property === 'ex:credit',
    );
    expect(later.map((record) => record.candidate)).toEqual([lastWitness.candidate]);
    expect(
      later[0]!.dependencies.some(
        (dependency) =>
          dependency.kind === 'subject' && dependency.subject === indexed(lastWitness).qualifiers![0]!.value,
      ),
    ).toBe(true);
  } finally {
    await f.close();
  }
}, 300_000);

test('one immutable release projects each native subject type and keeps exact currentness without a meaning type', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const source = publicFilterSource(f.config);
    const person = await f.create('schema:Person');
    const book = await f.create('schema:Book', {
      'schema:inLanguage': [statement('schema:inLanguage', 'ja')],
    });
    const personProjection = await complete(f, source, person);
    const bookProjection = await complete({ ...f, meaning: structuredClone(f.meaning) }, source, book);
    expect(personProjection.records).toEqual([]);
    expect(bookProjection.records.map((record) => indexed(record))).toContainEqual(
      expect.objectContaining({ property: 'schema:inLanguage', value: 'ja' }),
    );
    const current = (page: typeof bookProjection.page) =>
      retainedPublicFilterProjectionDependenciesCurrent(
        f.db.pool,
        { page, meaning: { digest: f.meaning.digest } },
        readContext(),
      );
    expect(await current(personProjection.page)).toBe(true);
    expect(await current(bookProjection.page)).toBe(true);
    const obsoleteMeaning = { ...f.meaning, type: 'schema:Book' };
    await expect(
      source.readPublicFilterProjectionPage({
        subject: book,
        meaning: obsoleteMeaning,
        inputLimit: 16,
        frontier: null,
        context: readContext(),
      }),
    ).rejects.toBeInstanceOf(TypeError);
    await f.post(`/v1/subjects/${person}:hide`, { reason: 'Retire the exact native projection' });
    expect(await current(personProjection.page)).toBe(false);
  } finally {
    await f.close();
  }
});

test('complete native public projection preserves unknowns and disclosure dependencies', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const source = publicFilterSource(f.config);
    const target = await f.create();
    const qualifierTarget = await f.create('skos:Concept');
    const rich = statement('schema:author', target, [
      snak('ex:left', qualifierTarget),
      snak('wdt:P1114', { amount: '+1.25', unit: '1' }),
    ]);
    const unknown = { property: { id: 'schema:author' }, value: { type: 'somevalue' }, qualifiers: [] };
    const none = { property: { id: 'schema:author' }, value: { type: 'novalue' }, qualifiers: [] };
    const subject = await f.create('schema:Book', { 'schema:author': [unknown, none, rich] });
    const projection = await complete(f, source, subject);
    expect(projection.records).toHaveLength(3);
    expect(projection.records.map((record) => record.statement.value.type).sort()).toEqual([
      'novalue',
      'somevalue',
      'value',
    ]);
    for (const record of projection.records) {
      expect(record.indexed, 'No scalar cast, partial qualifier drop or sentinel').toBeNull();
      expect(record.candidate).toBe(record.statement.id);
      expect(record.release).toBe(f.meaning.digest);
      expect(record.statement.rezics).toEqual({ release: record.release, revision: record.revision });
      expect(record.source).toBeNull();
      expect(record.dependencies.some((key) => key.kind === 'selection' && key.candidate === record.candidate)).toBe(
        true,
      );
    }
    const concrete = projection.records.find((record) => record.statement.value.type === 'value')!;
    expect(concrete.statement.value).toEqual(rich.value);
    expect(concrete.statement.qualifiers.map(({ property, value }) => ({ property: property.id, value }))).toEqual([
      { property: 'ex:left', value: rich.qualifiers[0]!.value },
      { property: 'wdt:P1114', value: rich.qualifiers[1]!.value },
    ]);
    expect(concrete.statement.qualifiers[1]!.property.data_type).toBe('quantity');
    expect(concrete.dependencies.some((key) => key.kind === 'subject' && key.subject === qualifierTarget)).toBe(true);
    // Null coverage reaches the EXISTING Boolean grammar as unresolved, never as an empty false set.
    const { compileCurrentFilter } = await import('../../src/search/current-filter-plan.ts');
    const negative = compileCurrentFilter({ not: { statement: { property: 'schema:author', in: [target] } } });
    expect(negative.evaluate(['not_proven'])).toBe('not_proven');
    await f.post(`/v1/subjects/${qualifierTarget}:hide`, { reason: 'Rich qualifier dependency reduction' });
    const hidden = await complete(f, source, subject);
    expect(hidden.records.some((record) => record.candidate === concrete.candidate)).toBe(false);
    expect(hidden.repairLocators.some((locator) => locator.candidate === concrete.candidate)).toBe(true);
    // The selected unknowns survive; hidden qualifier data never becomes a negative-match witness.
    expect(hidden.records.map((record) => record.statement.value.type).sort()).toEqual(['novalue', 'somevalue']);
  } finally {
    await f.close();
  }
});

test('native concrete public statements retain unknown qualifier values and foreign dependencies', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const source = publicFilterSource(f.config);
    for (const type of ['somevalue', 'novalue'] as const) {
      const target = await f.create();
      const qualifierTarget = await f.create('skos:Concept');
      const input = {
        ...snak('schema:author', target),
        qualifiers: [{ property: { id: 'ex:left' }, value: { type } }, snak('ex:right', qualifierTarget)],
      };
      const subject = await f.create('schema:Book', { 'schema:author': [input] });
      const projection = await complete(f, source, subject);
      expect(projection.records).toHaveLength(1);
      const record = projection.records[0]!;
      expect(record.indexed, 'Concrete main value cannot hide unresolved qualifier coverage').toBeNull();
      expect(record.statement.value).toEqual(input.value);
      expect(
        record.statement.qualifiers.map(({ property, value }) => ({ property: { id: property.id }, value })),
      ).toEqual(input.qualifiers);
      expect(record.candidate).toBe(record.statement.id);
      expect(record.release).toBe(f.meaning.digest);
      expect(record.statement.rezics).toEqual({ release: record.release, revision: record.revision });
      expect(record.dependencies.some((key) => key.kind === 'selection' && key.candidate === record.candidate)).toBe(
        true,
      );
      expect(record.dependencies.some((key) => key.kind === 'subject' && key.subject === qualifierTarget)).toBe(true);
      await f.post(`/v1/subjects/${qualifierTarget}:hide`, { reason: 'Concrete dependency beside unknown qualifier' });
      const hidden = await complete(f, source, subject);
      expect(hidden.records).toEqual([]);
      expect(hidden.repairLocators.some((locator) => locator.candidate === record.candidate)).toBe(true);
    }
  } finally {
    await f.close();
  }
});
