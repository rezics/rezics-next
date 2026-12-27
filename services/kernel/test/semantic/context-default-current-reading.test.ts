import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Release } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createPool, withConnection, withQueryAccounting, type QueryAccounting } from '../../src/database/pool.ts';
import { noEffect, runCommand, type CommandTransaction } from '../../src/command/command.ts';
import { effectsRelay, launchWork, registerEffects, shutdownWork } from '../../src/events/effects.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { startRelays } from '../../src/events/relays.ts';
import { minimizeHistoryOutbox } from '../../src/history/adapters/outbox.ts';
import { minimizeRecordHistoryPurge, prepareRecordHistoryPurge } from '../../src/history/adapters/record-purge.ts';
import { observeSemanticLinkOutboxReadiness } from '../../src/history/adapters/semantic-link-consumer.ts';
import { encodeLocator } from '../../src/history/contract/index.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createSemanticLocatorEffect, SEMANTIC_LOCATOR_SCHEDULED } from '../../src/semantic/account-erasure.ts';
import { createCanonicalGenerationWakeEffect } from '../../src/semantic/canonical-generation-delivery.ts';
import { SubjectNotFoundError, SubjectProjectionPreparingError } from '../../src/semantic/contract/subject-errors.ts';
import { LINKS_CHANGED, RELATION_PUBLICATION_PROGRESS } from '../../src/semantic/events.ts';
import {
  applyRelationProjection,
  contextRelationRepair,
  LINKS_CONSUMER,
  linkProjection,
  listSubjectLinks,
  listSubjectRelations,
} from '../../src/semantic/links.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { mergeSubjectsInCommand } from '../../src/semantic/merges.ts';
import {
  advanceRelationPublication,
  checkpointRelationPublication,
  deliverRelationPublicationPage,
  prepareRelationPublication,
  readNextRelationPublication,
  readRelationPublication,
  readRelationPublicationSources,
  relationPublicationSource,
  RelationPublicationSourceUnavailableError,
  type RelationPublicationAttempt,
  type RepairProjectedRelation,
} from '../../src/semantic/relation-publication.ts';
import { contextAccess } from '../../src/semantic/context-access-port.ts';
import { readContextDefaultsSnapshot } from '../../src/semantic/context.ts';
import { pendingRelationRanges, settleRelationReceiver } from '../../src/semantic/relation-receiver-coverage.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { prepareRecordPurgeAuthority } from '../../src/semantic/record-purge-authority.ts';
import { readSemanticRecordSourceSet } from '../../src/semantic/record-source-set.ts';
import { readCandidateDisclosure } from '../../src/semantic/disclosure.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';
import { signedLinkBirth } from './support/signed-link-birth.ts';

const f = await createDeletionFixture();
f.actions.push('moderation:hide');
beforeAll(f.setup);
afterAll(f.close);

test('persisted Context defaults agree across correction readings and rebuilt relation layers', async () => {
  const property = 'schema:author';
  async function request(method: string, path: string, body?: unknown, persona: 'owner' | 'platform' = 'owner') {
    const answer = await f.call(method, path, persona, body);
    expect([200, 201], JSON.stringify(answer.body)).toContain(answer.status);
    return answer.body;
  }
  for (const action of [
    'definitions:publish',
    'definitions:activate',
    'gate:definition_publication',
    'context:accept',
    'context:adopt',
  ])
    await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', action);
  await f.real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'platform', 'moderation:hide');

  async function activateDefaults(mode: 'inherit' | 'suppress') {
    const active = await request('GET', '/v1/definitions/active');
    const release = structuredClone(bundledRelease) as Release;
    release.contexts = { readers: { labels: { en: 'Readers' }, defaults: { [property]: mode } } };
    const published = await request('POST', '/v1/definitions/releases', { release });
    await request('POST', `/v1/definitions/releases/${published.digest}:activate`, { expected_head: active.head });
    return published.digest as string;
  }
  const createContext = async () =>
    (await request('POST', '/v1/contexts', { labels: { en: 'Readers' }, settings: 'readers' })).context;
  const originalRelease = await activateDefaults('suppress');
  const lateRegistration = await createContext();
  const suppressed = await createContext();
  const overridden = await createContext();
  const nextRelease = await activateDefaults('inherit');
  const inherited = await createContext();
  expect(nextRelease).not.toBe(originalRelease);
  expect((await request('GET', `/v1/contexts/${suppressed.id}`)).context).toEqual(suppressed);
  expect(suppressed).toMatchObject({ settings: { release: originalRelease }, defaults: { [property]: 'suppress' } });
  expect(inherited).toMatchObject({ settings: { release: nextRelease }, defaults: { [property]: 'inherit' } });

  const target = await f.person();
  const subject = (await request('POST', '/v1/subjects', { type: 'schema:Book', labels: { en: 'Correction' } })).subject
    .id as string;
  const candidatePath = `/v1/subjects/${subject}/candidates`;
  const propose = async (evidence: string) => {
    const result = await request('POST', candidatePath, {
      statement: {
        ...f.snak(property, target),
        references: [{ parts: [f.snak('schema:url', evidence)] }],
      },
    });
    return result.candidate as string;
  };
  const candidates = (context: string) =>
    request('GET', `${candidatePath}?${new URLSearchParams({ property, target, context })}`);
  const accept = (candidate: string, context: string) =>
    request('POST', `${candidatePath}/${candidate}:accept`, { context, expected_head: null });
  async function select(
    context: string,
    mode: 'inherit' | 'replace' | 'suppress',
    candidate?: string,
    rank: 'normal' | 'preferred' = 'normal',
  ) {
    const page = await candidates(context);
    return request('POST', `/v1/subjects/${subject}:adopt`, {
      context,
      property,
      target,
      mode,
      expected_head: page.adoption?.head ?? null,
      selection: candidate ? [{ candidate, rank }] : [],
    });
  }
  const original = await propose('https://example.test/original');
  await accept(original, GLOBAL_CONTEXT);
  await select(GLOBAL_CONTEXT, 'replace', original);
  const revisions = new Map<string, number>();
  for (const { id } of [suppressed, inherited, overridden]) {
    await accept(original, id);
    revisions.set(id, (await f.revisions(subject)).at(-1)!.revision);
    expect((await candidates(id)).adoption).toBeNull();
  }
  async function reading(context: string, rank: 'normal' | 'preferred' | null) {
    const page = await candidates(context);
    expect(page.candidates.find((row: { id: string }) => row.id === original)).toMatchObject({
      rank,
      decision: 'accepted',
    });
    const detail = await request('GET', `/v1/subjects/${subject}/revisions/${revisions.get(context)!}`);
    expect(detail.change).toMatchObject({
      kind: 'decision',
      candidate: original,
      context,
      reading: { decision: { verdict: 'accept' }, selected: rank !== null, rank },
    });
  }
  async function suppressedMirrors(candidate: string) {
    return (
      await f.admin.query<{ side: string }>(
        `SELECT 'out' AS side FROM semantic.outbound_link
         WHERE route=$1 AND subject_id=$2 AND context_id=$3 AND property=$4 AND statement_id=$5 AND present AND suppressed
         UNION ALL SELECT 'in' FROM semantic.inbound_link
         WHERE route=$6 AND subject_id=$7 AND source_subject_id=$2 AND context_id=$3 AND property=$4
           AND statement_id=$5 AND present AND suppressed ORDER BY side`,
        [routeOf(subject), subject, suppressed.id, property, candidate, routeOf(target), target],
      )
    ).rows.map(({ side }) => side);
  }
  await f.caughtUp(subject);
  expect(await suppressedMirrors(original)).toEqual(['in', 'out']);
  await reading(suppressed.id, null);
  await reading(inherited.id, 'normal');
  await reading(overridden.id, null);
  await select(overridden.id, 'inherit');
  await reading(overridden.id, 'normal');
  await select(overridden.id, 'replace', original, 'preferred');
  await reading(overridden.id, 'preferred');
  await select(inherited.id, 'suppress');
  await reading(inherited.id, null);
  await select(inherited.id, 'inherit');

  const replacement = await propose('https://example.test/replacement');
  await accept(replacement, GLOBAL_CONTEXT);
  const route = routeOf(subject)!;
  const {
    rows: [address],
  } = await f.admin.query<{ slot: string }>(
    'SELECT slot_id::text AS slot FROM semantic.candidate WHERE route=$1 AND subject_id=$2 AND candidate_id=$3',
    [route, subject, replacement],
  );
  // Retained registrations with no surviving Context are still part of the slot walk.
  const retired = Array.from({ length: 70 }, () => `00000000-0001${newId(route).slice(13)}`);
  await f.admin.query(
    `INSERT INTO semantic.relation_context_slot(route,subject_id,slot_id,context_id)
      SELECT $1,$2,$3,context_id FROM unnest($4::uuid[]) AS context_id`,
    [route, subject, address!.slot, retired],
  );
  const late = await createContext();
  await select(late.id, 'suppress');
  expect([...retired, late.id].sort().indexOf(late.id)).toBeGreaterThanOrEqual(64);

  const latestGlobal = await candidates(GLOBAL_CONTEXT);
  const scopes: string[] = [];
  const accounting: QueryAccounting = {
    connection: (dispatch) => dispatch(),
    query(sql, _operands, dispatch) {
      scopes.push(sql);
      return dispatch();
    },
  };
  await withQueryAccounting(accounting, () =>
    request('POST', `/v1/subjects/${subject}:adopt`, {
      context: GLOBAL_CONTEXT,
      property,
      target,
      mode: 'replace',
      expected_head: latestGlobal.adoption.head,
      selection: [{ candidate: replacement, rank: 'normal' }],
    }),
  );
  const registryQueries = scopes.filter((sql) => sql.includes('semantic.relation_context_slot'));
  console.info(
    `CONTEXT_GLOBAL_ADOPTION registered=${retired.length + 4} SQL=${scopes.length} registry_lookups=${registryQueries.length}`,
  );
  expect(registryQueries).toHaveLength(1);
  expect(scopes.filter((sql) => sql.includes('INSERT INTO semantic.relation_publication'))).toHaveLength(1);
  expect(
    registryQueries.every((sql) => !sql.includes('semantic.context AS context') && !sql.includes('semantic.adoption')),
  ).toBe(true);
  const partition = partitionOf(route);
  async function latestOrigin() {
    const {
      rows: [row],
    } = await f.admin.query<{
      origin_epoch: number;
      origin_position: string;
      publication_id: string;
    }>(
      `SELECT p.origin_epoch, p.origin_position::text, p.publication_id::text
        FROM semantic.relation_publication p WHERE partition_no = $1
        ORDER BY p.origin_epoch DESC, p.origin_position DESC LIMIT 1`,
      [partition],
    );
    return { partition, epoch: row!.origin_epoch, position: BigInt(row!.origin_position), id: row!.publication_id };
  }
  const origin = await latestOrigin();
  const retained = await readRelationPublication(f.admin, origin);
  expect(retained).toMatchObject({
    publication_id: origin.id,
    dirty_keys: 2,
    generation: 1,
    phase: 'queued',
  });
  const envelope = await readCommittedProjectionEnvelope(f.admin, origin, 64, 'projector');
  expect(envelope).toBeDefined();
  if (!envelope) throw new Error('Missing the retained Global adoption envelope');
  for (const { type, data } of envelope.events) {
    if (type !== LINKS_CHANGED) continue;
    for (const { context_id } of (data as { changes: { context_id?: string }[] }).changes)
      expect(context_id ?? GLOBAL_CONTEXT).toBe(GLOBAL_CONTEXT);
  }
  const source = relationPublicationSource(envelope, retained!);
  expect(relationPublicationSource({ ...envelope, position: envelope.position + 1n }, retained!)).toBeNull();
  expect(source!.slot).toBe(address!.slot);
  expect(retained!.origin_input).toMatchObject({ subject, slot: address!.slot, revision: source!.revision });
  const custodyInput = JSON.stringify(retained!.origin_input);
  for (const field of ['external', 'source_type', 'order_key', 'references', 'Correction'])
    expect(custodyInput).not.toContain(field);
  expect(source!.changes.map(({ statement, present }) => ({ statement, present }))).toEqual(
    [
      { statement: original, present: false },
      { statement: replacement, present: true },
    ].sort((left, right) => left.statement.localeCompare(right.statement)),
  );
  expect(
    relationPublicationSource(
      { ...envelope, events: envelope.events.filter(({ type }) => type !== LINKS_CHANGED) },
      retained!,
    ),
  ).toBeNull();
  await reading(suppressed.id, null);
  await reading(inherited.id, null);
  await reading(overridden.id, 'preferred');

  // Exercise retiring a refused generation before the first relay delivery.
  expect(await readRelationPublication(f.admin, origin)).toMatchObject({ dirty_keys: 2, phase: 'queued' });
  expect(await readNextRelationPublication(f.admin, partition)).toMatchObject({ publication_id: origin.id });

  const outward = { route, subject, property, inbound: false };
  const inward = { route: routeOf(target)!, subject: target, property, inbound: true };
  const ranges = [outward, inward];
  const readProof = contextAccess().readRelationContext!;
  async function compareContextReads() {
    await withConnection(f.pool, async (client) => {
      for (const id of [inherited.id, suppressed.id]) {
        const defaults = await readContextDefaultsSnapshot(client, id);
        expect(defaults).not.toBeNull();
        for (const range of [outward, inward, { ...inward, property: null }, { ...outward, property: 'schema:name' }]) {
          const pending = (await pendingRelationRanges(client, [range])).length > 0;
          expect(await readProof(client, id, range)).toEqual({ defaults: defaults!, pending });
        }
      }
    });
  }
  const homes = new Set(ranges.map((range) => partitionOf(range.route))).size;
  const progress = { type: RELATION_PUBLICATION_PROGRESS, data: { partition, publication_id: origin.id } };
  const sourceWrite = (body: (tx: CommandTransaction) => Promise<boolean>) =>
    runCommand(f.pool, { maintenance: true, partition }, async (tx) =>
      (await body(tx)) ? { value: true, events: [progress] } : noEffect(false),
    ).then(({ value }) => value);
  const firstAttempt: RelationPublicationAttempt = { ...origin, generation: 1 };
  // A receiver that has already retired this exact generation refuses the provisional plan.
  await runCommand(f.pool, { maintenance: true, partition: partitionOf(inward.route) }, async (tx) => {
    expect(await settleRelationReceiver(tx, firstAttempt, [inward])).toBe(true);
    return { value: null, events: [progress] };
  });
  expect(await prepareRelationPublication(f.pool, envelope)).toEqual(firstAttempt);
  expect(await prepareRelationPublication(f.pool, envelope)).toEqual(firstAttempt);
  expect(await sourceWrite((tx) => advanceRelationPublication(tx, firstAttempt, 'armed'))).toBe(false);
  let outcome: Awaited<ReturnType<typeof deliverRelationPublicationPage>>;
  do outcome = await deliverRelationPublicationPage(f.pool, firstAttempt, 'arm');
  while (outcome === 'delivered');
  expect(outcome).toBe('refused');
  expect(await sourceWrite((tx) => advanceRelationPublication(tx, firstAttempt, 'abandoned'))).toBe(false);
  for (let page = 0; page < homes; page++)
    expect(await deliverRelationPublicationPage(f.pool, firstAttempt, 'settle')).toBe('delivered');
  expect(await sourceWrite((tx) => advanceRelationPublication(tx, firstAttempt, 'abandoned'))).toBe(true);

  // A restarted worker sees the newer attempt and cannot deliver pages from the retired one.
  expect(await deliverRelationPublicationPage(f.pool, firstAttempt, 'arm')).toBe('idle');
  const restarted = await readRelationPublication(f.admin, origin);
  expect(restarted).toMatchObject({ generation: 2, phase: 'queued' });
  const secondAttempt = { ...origin, generation: restarted!.generation };
  expect(await prepareRelationPublication(f.pool, envelope)).toEqual(secondAttempt);
  for (let page = 0; page < homes; page++)
    expect(await deliverRelationPublicationPage(f.pool, secondAttempt, 'arm')).toBe('delivered');
  expect(await sourceWrite((tx) => advanceRelationPublication(tx, secondAttempt, 'armed'))).toBe(true);
  await compareContextReads();
  expect(await sourceWrite((tx) => checkpointRelationPublication(tx, firstAttempt, null, suppressed.id))).toBe(false);
  expect(await sourceWrite((tx) => checkpointRelationPublication(tx, secondAttempt, null, suppressed.id))).toBe(false);
  expect(await sourceWrite((tx) => advanceRelationPublication(tx, secondAttempt, 'settling'))).toBe(false);
  await f.caughtUp(subject);
  expect(await readRelationPublication(f.admin, origin)).toMatchObject({ generation: 2, phase: 'complete' });
  await compareContextReads();
  expect(await readNextRelationPublication(f.admin, partition)).toBeNull();

  // Public readers recheck defaults. Inspect the sparse layer as well, so that rechecking cannot mask a bad delta.
  async function layer(expected: { context: string; candidate: string; suppressed: boolean }[]) {
    await f.caughtUp(subject);
    await f.caughtUp(target);
    const { rows } = await f.admin.query(
      `SELECT context_id AS context, statement_id AS candidate, suppressed
         FROM semantic.outbound_link
        WHERE route=$1 AND subject_id=$2 AND property=$3 AND context_id=ANY($4::uuid[]) AND present`,
      [route, subject, property, [suppressed.id, inherited.id, overridden.id, late.id]],
    );
    expect(rows).toHaveLength(expected.length);
    expect(rows).toEqual(expect.arrayContaining(expected));
  }
  const local = { context: overridden.id, candidate: original, suppressed: false };
  const selectedLayer = [
    local,
    { context: suppressed.id, candidate: replacement, suppressed: true },
    { context: overridden.id, candidate: replacement, suppressed: true },
    { context: late.id, candidate: replacement, suppressed: true },
  ];
  await layer(selectedLayer);
  const custody = await f.admin.query(
    `SELECT link.context_id::text AS context FROM semantic.inbound_link link
     JOIN semantic.erasure_locator receipt ON receipt.partition_no=link.route/16
       AND receipt.store='inbound_link' AND receipt.record_key=link.erasure_key
     WHERE link.route=$1 AND link.subject_id=$2 AND link.source_subject_id=$3 AND link.property=$4
       AND link.present AND receipt.account_id=$5 AND receipt.role='actor'
       AND (link.context_id,link.statement_id) IN (($6::uuid,$7::uuid),($8::uuid,$9::uuid))
     ORDER BY link.context_id`,
    [routeOf(target), target, subject, property, f.accounts.owner, overridden.id, original, suppressed.id, replacement],
  );
  expect(custody.rows.map((row) => row.context)).toEqual([overridden.id, suppressed.id].sort());
  // The previous Global selection is now pinned only by the replacement
  // Context. Its suppression of the new Global selection must survive.
  const localPath = `${candidatePath}/${original}`;
  const localKey = `"${randomUUID()}"`;
  const currentLocal = () => readCandidateDisclosure(f.admin, { subject, candidate: original });
  const selector = () => scopes.filter((sql) => sql.includes('semantic.relation_context_slot'));
  const localOnly = async (visible: boolean) => {
    await layer(visible ? selectedLayer : selectedLayer.filter((row) => row !== local));
    const query = new URLSearchParams({ property, context: overridden.id });
    const forward = await request('GET', `/v1/subjects/${subject}/relations?${query}`);
    const inverse = await request('GET', `/v1/subjects/${target}/links?${query}`);
    expect(forward.relations.map((row: { statement: { id: string } }) => row.statement.id)).toEqual(
      visible ? [original] : [],
    );
    expect(
      inverse.links
        .filter((row: { subject: string }) => row.subject === subject)
        .map((row: { statement: string }) => row.statement),
    ).toEqual(visible ? [original] : []);
  };
  scopes.length = 0;
  const deleted = await withQueryAccounting(accounting, () =>
    f.call('DELETE', localPath, 'owner', undefined, localKey),
  );
  expect(deleted.status).toBe(200);
  expect(selector()).toHaveLength(1);
  expect(selector()[0]).toContain('semantic.adoption');
  const hidden = await currentLocal();
  expect(hidden?.disclosed).toBe(false);
  expect((await f.call('DELETE', localPath, 'owner', undefined, localKey)).status).toBe(200);
  expect(await currentLocal()).toEqual(hidden);
  await localOnly(false);
  await request('POST', `${localPath}:restoreDeleted`, {});
  expect((await currentLocal())?.disclosed).toBe(true);
  await localOnly(true);
  await request(
    'POST',
    `${localPath}:takedown`,
    {
      notice: { complaint: 'Local contribution review', received_at: f.clock().toISOString(), scope: '/' },
    },
    'platform',
  );
  expect((await currentLocal())?.disclosed).toBe(false);
  await localOnly(false);
  await request('POST', `${localPath}:restore`, { reason: 'Local review completed' }, 'platform');
  await localOnly(true);

  await request('DELETE', `${candidatePath}/${replacement}`);
  await layer([local]);
  // It is hidden from the disclosed before view but still in the raw Global
  // selection. All suppressions must be reinstalled on restore.
  scopes.length = 0;
  await withQueryAccounting(accounting, () => request('POST', `${candidatePath}/${replacement}:restoreDeleted`, {}));
  expect(selector()).toHaveLength(2);
  expect(selector()[0]).toContain('ORDER BY context_id DESC LIMIT 1');
  expect(selector()[1]).toContain('INSERT INTO semantic.relation_publication');
  expect(selector().every((sql) => !sql.includes('semantic.adoption'))).toBe(true);
  await layer(selectedLayer);

  const notice = { notice: { complaint: 'Contribution review', received_at: f.clock().toISOString(), scope: '/' } };
  for (const path of [`${candidatePath}/${replacement}`, `/v1/subjects/${subject}`]) {
    await request('POST', `${path}:takedown`, notice, 'platform');
    await f.caughtUp(subject);
    await request('POST', `${path}:restore`, { reason: 'Review completed' }, 'platform');
    await layer(selectedLayer);
  }
  for (const [context, expected] of [
    [suppressed.id, []],
    [late.id, []],
    [inherited.id, [replacement]],
    [overridden.id, [original]],
  ] as [string, string[]][]) {
    const query = new URLSearchParams({ property, context });
    const forward = await request('GET', `/v1/subjects/${subject}/relations?${query}`);
    expect(forward.relations.map((row: { statement: { id: string } }) => row.statement.id)).toEqual(expected);
    const inverse = await request('GET', `/v1/subjects/${target}/links?${query}`);
    expect(
      inverse.links
        .filter((row: { subject: string }) => row.subject === subject)
        .map((row: { statement: string }) => row.statement),
    ).toEqual(expected);
  }
  await reading(suppressed.id, null);
  await reading(inherited.id, null);
  await reading(overridden.id, 'preferred');

  const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(72)]]) };
  async function fenceOwner(fenced: boolean) {
    await f.admin.query('UPDATE access.account SET authn_fenced=$1 WHERE route=$2 AND account_id=$3', [
      fenced,
      routeOf(f.accounts.owner),
      f.accounts.owner,
    ]);
  }
  try {
    await fenceOwner(true);
    expect(await readProof(f.admin, suppressed.id, inward)).toBeNull();
  } finally {
    await fenceOwner(false);
  }
  for (const context of [inherited.id, suppressed.id]) {
    for (const read of [listSubjectRelations, listSubjectLinks]) {
      let attempted = false;
      try {
        await expect(
          read(f.pool, ring, {
            routeKey: f.routeKey,
            subject: read === listSubjectRelations ? subject : target,
            property,
            context,
            limit: 1,
            seen: [],
            caughtUp: true,
            includeLabels: false,
            release: bundledRelease,
            authorize: async () => {
              attempted = true;
              await fenceOwner(true);
              return true;
            },
          }),
        ).rejects.toBeInstanceOf(SubjectNotFoundError);
        expect(attempted).toBe(true);
      } finally {
        await fenceOwner(false);
      }
    }
  }

  const beforeRankChange = await latestOrigin();
  expect(beforeRankChange.position).toBeGreaterThan(origin.position);
  scopes.length = 0;
  await withQueryAccounting(accounting, () => select(GLOBAL_CONTEXT, 'replace', replacement, 'preferred'));
  expect(scopes.some((sql) => sql.includes('semantic.relation_context_slot'))).toBe(false);
  expect(await latestOrigin()).toEqual(beforeRankChange);
  expect(
    (await candidates(GLOBAL_CONTEXT)).candidates.find((row: { id: string }) => row.id === replacement)?.rank,
  ).toBe('preferred');

  await request('DELETE', `/v1/contexts/${suppressed.id}`);
  expect((await f.call('GET', `/v1/contexts/${suppressed.id}`, 'owner')).status).toBe(404);
  const nextSelection = await select(GLOBAL_CONTEXT, 'replace', original);
  const nextOrigin = await latestOrigin();
  const laterSelection = await select(GLOBAL_CONTEXT, 'replace', replacement);
  const laterOrigin = await latestOrigin();
  const [laterSlot] = (
    await f.admin.query<{ event_seq: number }>(
      'SELECT event_seq FROM core.outbox WHERE partition_no=$1 AND position=$2 AND type=$3',
      [partition, laterOrigin.position.toString(), LINKS_CHANGED],
    )
  ).rows;
  const laterLocator = {
    artifactType: 'outbox-event/v1' as const,
    partitionNo: partition,
    position: laterOrigin.position,
    eventSeq: laterSlot!.event_seq,
  };
  expect(await observeSemanticLinkOutboxReadiness(f.pool, laterLocator)).toEqual({
    ready: false,
    gap: 'semantic-link-projection-pending',
  });
  expect(laterOrigin.position > nextOrigin.position).toBe(true);
  expect(await readNextRelationPublication(f.admin, partition)).toMatchObject({ publication_id: nextOrigin.id });
  async function minimizeRelationPayloads(point: typeof nextOrigin) {
    // Exercise the actual outbox decoder with the same physical rewrite as History.
    const minimized = await f.admin.query(
      `UPDATE core.outbox SET payload_state='minimized', subject=NULL, data='{}'::jsonb
       WHERE (partition_no, epoch, position, type) = ($1, $2, $3, $4) AND payload_state='present'
       RETURNING payload_state,subject,data`,
      [point.partition, point.epoch, point.position.toString(), LINKS_CHANGED],
    );
    expect(minimized.rowCount).toBeGreaterThan(0);
    for (const row of minimized.rows) expect(row).toEqual({ payload_state: 'minimized', subject: null, data: {} });
  }
  await minimizeRelationPayloads(nextOrigin);

  let releaseSparseRepair = false;
  let holdWithdrawalRepair = false;
  let interruptInbound = true;
  let repairEntries = 0;
  const pause = new Error('Interrupted before the inward repair committed');
  const nativeRepair = contextRelationRepair(f.pool, f.routeKey);
  const repair: RepairProjectedRelation = {
    authorizeSources: nativeRepair.authorizeSources,
    readPayloads: nativeRepair.readPayloads,
    async plan(...args) {
      repairEntries++;
      return nativeRepair.plan(...args);
    },
    apply(...args) {
      if (!releaseSparseRepair) return Promise.resolve(false);
      const page = args[3];
      if (holdWithdrawalRepair && page.contexts.length) return Promise.resolve(false);
      if (interruptInbound && page.contexts.some(({ context }) => context === suppressed.id))
        return withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            query(sql, _operands, dispatch) {
              if (sql.includes('INSERT INTO semantic.inbound_link (')) {
                interruptInbound = false;
                throw pause;
              }
              return dispatch();
            },
          },
          () => nativeRepair.apply(...args),
        );
      return nativeRepair.apply(...args);
    },
  };
  async function advanceUntil(relay: ReturnType<typeof linkProjection>, expected: string, point = nextOrigin) {
    for (let iteration = 0; iteration < 64; iteration++) {
      if ((await readRelationPublication(f.admin, point))?.phase === expected) return;
      await relay.run(partition);
    }
    const work = await readRelationPublication(f.admin, point);
    throw new Error(`Relation projection did not reach ${expected}: ${JSON.stringify(work)} at ${await checkpoint()}`);
  }
  async function checkpoint() {
    const { rows } = await f.admin.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
      [partition, LINKS_CONSUMER],
    );
    return BigInt(rows[0]!.position);
  }
  async function globalMembership() {
    return (
      await f.admin.query<{ statement: string }>(
        `SELECT statement_id::text AS statement FROM semantic.outbound_link
       WHERE route=$1 AND subject_id=$2 AND context_id=$3 AND property=$4 AND present`,
        [route, subject, GLOBAL_CONTEXT, property],
      )
    ).rows.map(({ statement }) => statement);
  }
  const beforeRestart = linkProjection(f.pool, repair);
  await advanceUntil(beforeRestart, 'arming');
  await beforeRestart.run(partition);
  expect(await checkpoint()).toBe(nextOrigin.position - 1n);
  expect(await globalMembership()).toEqual([replacement]);
  expect(repairEntries).toBe(0);
  const restartedRelay = linkProjection(f.pool, repair);
  await advanceUntil(restartedRelay, 'armed');
  expect(await globalMembership()).toEqual([replacement]);
  const survivor = await f.person('Relation publication merge destination');
  const redirect = () =>
    runCommand(f.pool, { maintenance: true, partition: partitionOf(routeOf(target)!) }, (tx, { transactionId }) =>
      mergeSubjectsInCommand(tx, transactionId, {
        survivor,
        redirected: target,
        release: { digest: nextRelease, release: bundledRelease },
      }),
    );
  await expect(redirect()).rejects.toBeInstanceOf(SubjectProjectionPreparingError);
  await advanceUntil(restartedRelay, 'projected');
  expect(await globalMembership()).toEqual([original]);
  const recoveredVersions = await f.admin.query(
    `SELECT source_revision,source_key_revision FROM semantic.outbound_link
     WHERE (route,subject_id,context_id,statement_id)=($1,$2,$3,$4) AND present
     UNION ALL SELECT source_revision,source_key_revision FROM semantic.inbound_link
     WHERE (route,subject_id,context_id,statement_id,source_subject_id)=($5,$6,$3,$4,$2) AND present`,
    [route, subject, GLOBAL_CONTEXT, original, routeOf(target), target],
  );
  expect(recoveredVersions.rows).toEqual(
    Array.from({ length: 2 }, () => ({
      source_revision: nextSelection.revision,
      source_key_revision: laterSelection.revision,
    })),
  );
  expect(await checkpoint()).toBe(nextOrigin.position - 1n);
  expect(await restartedRelay.run(partition)).toEqual({ status: 'busy' });
  expect(repairEntries).toBe(1);
  expect(await readRelationPublication(f.admin, laterOrigin)).toMatchObject({ phase: 'queued' });

  releaseSparseRepair = true;
  for (let iteration = 0; interruptInbound && iteration < 16; iteration++) {
    try {
      await restartedRelay.run(partition);
    } catch (error) {
      if (error !== pause) throw error;
    }
  }
  expect(interruptInbound).toBe(false);
  const interrupted = await readRelationPublication(f.admin, nextOrigin);
  expect(interrupted).toMatchObject({ phase: 'projected' });
  expect(interrupted!.repair_page).toBeDefined();
  expect(await checkpoint()).toBe(nextOrigin.position - 1n);
  expect(await suppressedMirrors(original)).toEqual(['out']);
  const beforeRetryPlans = repairEntries;
  const retried = linkProjection(f.pool, repair);
  const blockedHomes = (relay = retried) =>
    withConnection(f.pool, (client) => relay.blockedHomes!(client, [partition]));
  async function expectParkedOnRestart() {
    let scans = 0;
    let claims = 0;
    await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _operands, dispatch) {
          if (sql.includes("jsonb_array_length(repair_page -> 'contexts')")) scans++;
          return dispatch();
        },
      },
      async () => {
        const worker = startRelays(f.pool, [linkProjection(f.pool, repair)], {
          intervalMs: 10,
          observeSchedule(event) {
            if (event.kind === 'claim' && event.partition === partition) claims++;
          },
        });
        try {
          for (let poll = 0; scans < 3 && poll < 100; poll++) await Bun.sleep(10);
          expect(scans).toBeGreaterThanOrEqual(3);
          expect(claims).toBe(0);
        } finally {
          await worker.stop();
        }
      },
    );
  }
  // A retained plan cannot deliver positive membership while the native Source is withheld.
  await request('DELETE', `${candidatePath}/${original}`);
  expect(await retried.run(partition)).toEqual({ status: 'busy' });
  expect(await blockedHomes()).toEqual(new Set([partition]));
  await expectParkedOnRestart();
  expect(await readRelationPublication(f.admin, nextOrigin)).toMatchObject({ repair_page: interrupted!.repair_page });
  expect(await suppressedMirrors(original)).toEqual(['out']);
  await request('POST', `${candidatePath}/${original}:restoreDeleted`, {});
  expect(await blockedHomes()).toEqual(new Set());
  expect(await retried.run(partition)).toEqual({ status: 'busy' });
  expect(repairEntries).toBe(beforeRetryPlans);
  expect(await suppressedMirrors(original)).toEqual(['in', 'out']);
  expect(await readRelationPublication(f.admin, nextOrigin)).toMatchObject({ repair_page: null });
  const passed = (await readRelationPublication(f.admin, nextOrigin))!.after_context;
  expect(passed !== null && passed > lateRegistration.id).toBe(true);
  await select(lateRegistration.id, 'suppress');
  await advanceUntil(restartedRelay, 'complete');
  expect(await readRelationPublication(f.admin, nextOrigin)).toMatchObject({ origin_input: null });
  expect(await checkpoint()).toBe(nextOrigin.position);
  expect(await globalMembership()).toEqual([original]);
  expect(await readRelationPublication(f.admin, laterOrigin)).toMatchObject({ phase: 'queued' });
  await advanceUntil(restartedRelay, 'complete', laterOrigin);
  expect(await globalMembership()).toEqual([replacement]);
  expect(await checkpoint()).toBe(laterOrigin.position);
  expect(await observeSemanticLinkOutboxReadiness(f.pool, laterLocator)).toEqual({
    ready: false,
    gap: 'outbox-effects-not-dispatched',
  });
  await request('POST', `/v1/contexts/${suppressed.id}:restore`, {});
  expect(await suppressedMirrors(replacement)).toEqual(['in', 'out']);
  await f.caughtUp(subject);
  await f.caughtUp(target);
  const registeredMirrors = await f.admin.query(
    `SELECT 'out' AS side, statement_id::text AS statement, suppressed FROM semantic.outbound_link
     WHERE subject_id=$1 AND context_id=$2 AND property=$3 AND present
     UNION ALL SELECT 'in', statement_id::text, suppressed FROM semantic.inbound_link
     WHERE source_subject_id=$1 AND context_id=$2 AND property=$3 AND subject_id=$4 AND present ORDER BY side`,
    [subject, lateRegistration.id, property, target],
  );
  expect(registeredMirrors.rows).toEqual([
    { side: 'in', statement: replacement, suppressed: true },
    { side: 'out', statement: replacement, suppressed: true },
  ]);
  const query = new URLSearchParams({ property, context: suppressed.id });
  const restoredForward = await request('GET', `/v1/subjects/${subject}/relations?${query}`);
  const restoredInverse = await request('GET', `/v1/subjects/${target}/links?${query}`);
  expect(restoredForward.relations).toEqual([]);
  expect(restoredInverse.links.filter((row: { subject: string }) => row.subject === subject)).toEqual([]);

  async function subjectAtHome(label: string, type: string, home: number) {
    let key = randomUUID();
    while (partitionOf(subjectTarget(f.routeKey, f.accounts.owner, key).route) !== home) key = randomUUID();
    const result = await f.call('POST', '/v1/subjects', 'owner', { type, labels: { en: label } }, `"${key}"`);
    f.status(result, 201);
    const id: string = result.body.subject.id;
    expect(partitionOf(routeOf(id)!)).toBe(home);
    return id;
  }
  async function sparseSlot(holder: string, receiver: string, label: string) {
    const path = `/v1/subjects/${holder}/candidates`;
    const proposeSlot = async (suffix: string): Promise<string> => {
      const created = await request('POST', path, {
        statement: {
          ...f.snak(property, receiver),
          references: [{ parts: [f.snak('schema:url', `https://example.test/${label}/${suffix}`)] }],
        },
      });
      await request('POST', `${path}/${created.candidate}:accept`, { context: GLOBAL_CONTEXT, expected_head: null });
      return created.candidate;
    };
    const first = await proposeSlot('initial');
    const second = await proposeSlot('replacement');
    const adopt = async (context: string, candidate?: string) => {
      const state = await request('GET', `${path}?${new URLSearchParams({ property, target: receiver, context })}`);
      const result = await f.call('POST', `/v1/subjects/${holder}:adopt`, 'owner', {
        context,
        property,
        target: receiver,
        mode: candidate ? 'replace' : 'suppress',
        expected_head: state.adoption?.head ?? null,
        selection: candidate ? [{ candidate, rank: 'normal' }] : [],
      });
      expect([200, 201], JSON.stringify(result.body)).toContain(result.status);
      return result.headers.get('rezics-session-token');
    };
    await adopt(GLOBAL_CONTEXT, first);
    await adopt(suppressed.id);
    return { first, second, update: () => adopt(GLOBAL_CONTEXT, second) };
  }
  const independent = await subjectAtHome('Independent relation publication', 'schema:Book', partition);
  let independentTarget = await f.person('Independent receiver');
  while (partitionOf(routeOf(independentTarget)!) === partition) independentTarget = await f.person();
  const receiverHome = partitionOf(routeOf(independentTarget)!);
  const unrelated = await subjectAtHome('Unrelated receiver on the same home', 'schema:Person', receiverHome);
  const ordinarySurvivor = await f.person('Ordinary receiving survivor');
  const mergeReceiver = (redirected: string, survivor: string) =>
    runCommand(f.pool, { maintenance: true, partition: partitionOf(routeOf(redirected)!) }, (tx, { transactionId }) =>
      mergeSubjectsInCommand(tx, transactionId, {
        survivor,
        redirected,
        release: { digest: nextRelease, release: bundledRelease },
      }),
    );
  const independentSlot = await sparseSlot(independent, independentTarget, 'independent');
  const dependent = await subjectAtHome('Transitively ordered relation publication', 'schema:Book', partition);
  const earlierSlot = await sparseSlot(dependent, target, 'ordered-earlier');
  const dependentTarget = await f.person('Transitively ordered receiver');
  const dependentSlot = await sparseSlot(dependent, dependentTarget, 'ordered-later');
  const deferredHolder = await subjectAtHome('Later held relation publication', 'schema:Book', partition);
  const deferredTarget = await f.person('Later held receiver');
  const deferredSlot = await sparseSlot(deferredHolder, deferredTarget, 'later-held');
  await f.caughtUp(subject);

  await select(overridden.id, 'replace', replacement, 'preferred');
  await select(GLOBAL_CONTEXT, 'replace', original);
  const withdrawalOrigin = await latestOrigin();
  expect(withdrawalOrigin.position).toBeGreaterThan(laterOrigin.position);
  await advanceUntil(retried, 'projected', withdrawalOrigin);
  holdWithdrawalRepair = true;
  for (let iteration = 0; iteration < 10; iteration++) {
    const work = await readRelationPublication(f.admin, withdrawalOrigin);
    const page = work?.repair_page as { contexts: unknown[] } | null;
    if (page?.contexts.length) break;
    await retried.run(partition);
  }
  const withdrawalWork = (await readRelationPublication(f.admin, withdrawalOrigin))!;
  expect((withdrawalWork.repair_page as { contexts: unknown[] }).contexts.length).toBeGreaterThan(0);
  holdWithdrawalRepair = false;
  const withdrawalEnvelope = (await readCommittedProjectionEnvelope(f.admin, withdrawalOrigin, 64, 'projector'))!;
  const withdrawalSource = relationPublicationSource(withdrawalEnvelope, withdrawalWork)!;
  const attempt = { ...withdrawalOrigin, generation: withdrawalWork.generation, source: withdrawalSource };
  const originalEdge = withdrawalSource.changes.find(({ statement }) => statement === original)!;
  const link = withdrawalEnvelope.events.find(({ type }) => type === LINKS_CHANGED)!;
  const repairEnvelope = (inwardOnly: boolean) => [
    {
      ...withdrawalEnvelope,
      events: [
        {
          ...link,
          data: {
            subject,
            revision: withdrawalSource.revision,
            security_revision: withdrawalSource.securityRevision,
            changes: [
              {
                ...originalEdge,
                context_id: suppressed.id,
                suppressed: true,
                project_outbound: !inwardOnly,
              },
            ],
          },
        },
      ],
    },
  ];
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _operands, dispatch) {
          if (sql.includes('INSERT INTO semantic.inbound_link (')) throw pause;
          return dispatch();
        },
      },
      () => applyRelationProjection(f.pool, repairEnvelope(false), attempt),
    ),
  ).rejects.toBe(pause);
  expect(await suppressedMirrors(original)).toEqual(['out']);

  let former = await f.person('Former receiving identity');
  while (partitionOf(routeOf(former)!) === partition) former = await f.person('Former receiving identity');
  const historicalCopy = {
    ...withdrawalEnvelope,
    events: [
      {
        ...link,
        data: {
          subject,
          revision: withdrawalSource.revision,
          security_revision: withdrawalSource.securityRevision,
          changes: [GLOBAL_CONTEXT, ...retired].map((context_id, index) => ({
            ...originalEdge,
            context_id,
            target: former,
            project_outbound: false,
            present: index % 2 === 0,
          })),
        },
      },
    ],
  };
  await applyRelationProjection(f.pool, [historicalCopy]);
  await runCommand(f.pool, { maintenance: true, partition: partitionOf(routeOf(former)!) }, (tx, { transactionId }) =>
    mergeSubjectsInCommand(tx, transactionId, {
      survivor,
      redirected: former,
      release: { digest: nextRelease, release: bundledRelease },
    }),
  );
  const historicalMembers = async () =>
    (
      await f.admin.query<{ present: number; inactive: number }>(
        `SELECT count(*) FILTER (WHERE present)::integer AS present,
              count(*) FILTER (WHERE NOT present)::integer AS inactive
       FROM semantic.inbound_link WHERE route=$1 AND subject_id=$2 AND source_subject_id=$3 AND statement_id=$4`,
        [routeOf(former), former, subject, original],
      )
    ).rows[0]!;
  expect(await historicalMembers()).toEqual({ present: 36, inactive: 35 });

  await request('DELETE', `${candidatePath}/${original}`);
  const sourceStates = async () =>
    new Map(
      (await readRelationPublicationSources(f.pool, withdrawalSource, [original, replacement])).map(
        ({ candidate_id, state }) => [candidate_id, state],
      ),
    );
  expect((await sourceStates()).get(original)).toBe('withheld');
  await retried.run(partition);
  expect(await blockedHomes()).toEqual(new Set([partition]));
  // This ordinary removal overlaps the hole's receiver. Its holder is also the source of the next marked origin.
  await request('DELETE', `/v1/subjects/${dependent}/candidates/${earlierSlot.first}`);
  for (let position = 0; position < 70; position++)
    await runCommand(f.pool, { maintenance: true, partition }, async () => ({
      value: null,
      events: [{ type: RELATION_PUBLICATION_PROGRESS, data: { partition, publication_id: withdrawalOrigin.id } }],
    }));
  await dependentSlot.update();
  const dependentOrigin = await latestOrigin();
  const deferredSession = await deferredSlot.update();
  expect(deferredSession).toBeString();
  const deferredOrigin = await latestOrigin();
  expect(dependentOrigin.position - withdrawalOrigin.position).toBeGreaterThan(64n);
  expect(deferredOrigin.position).toBeGreaterThan(dependentOrigin.position);
  const sparse = linkProjection(f.pool, nativeRepair);
  expect(await blockedHomes(sparse)).toEqual(new Set());
  expect(await sparse.run(partition)).toEqual({ status: 'busy' });
  const scanInput = [partition, withdrawalOrigin.epoch, String(withdrawalOrigin.position)];
  const [cursor] = (
    await f.admin.query<{ through: string; retained: boolean }>(
      `SELECT scan.through_position::text AS through, EXISTS (
         SELECT FROM semantic.relation_publication_scan_subject AS prior
         WHERE (prior.partition_no, prior.origin_epoch, prior.origin_position, prior.subject_id) = ($1,$2,$3,$4)
       ) AS retained FROM semantic.relation_publication_scan AS scan
       WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position) = ($1,$2,$3)`,
      [...scanInput, dependent],
    )
  ).rows;
  expect(cursor?.retained).toBe(true);
  expect(BigInt(cursor!.through)).toBeGreaterThan(withdrawalOrigin.position);
  expect(BigInt(cursor!.through)).toBeLessThan(dependentOrigin.position);
  await advanceUntil(sparse, 'projected', deferredOrigin);
  const pauseDeferred = new Error('Interrupted the later repair before committing its inward page');
  const interruptDeferred = linkProjection(
    f.pool,
    {
      ...nativeRepair,
      apply(...args) {
        if (
          args[0].position !== deferredOrigin.position ||
          !args[3].contexts.some(({ context }) => context === suppressed.id)
        )
          return nativeRepair.apply(...args);
        return withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            query(sql, _operands, dispatch) {
              if (sql.includes('INSERT INTO semantic.inbound_link (')) throw pauseDeferred;
              return dispatch();
            },
          },
          () => nativeRepair.apply(...args),
        );
      },
    },
    { repairSteps: 8 },
  );
  await expect(
    (async () => {
      for (let turn = 0; turn < 16; turn++) await interruptDeferred.run(partition);
    })(),
  ).rejects.toBe(pauseDeferred);
  const deferredPage = (await readRelationPublication(f.admin, deferredOrigin))!.repair_page;
  const deferredCopies = async () =>
    (
      await f.admin.query<{ side: string; transaction_id: string }>(
        `SELECT 'out' AS side, recorded_transaction_id::text AS transaction_id FROM semantic.outbound_link
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3 AND context_id=$4 AND present
     UNION ALL SELECT 'in', recorded_transaction_id::text FROM semantic.inbound_link
       WHERE route=$5 AND subject_id=$6 AND source_subject_id=$2 AND statement_id=$3 AND context_id=$4 AND present
     ORDER BY side`,
        [
          routeOf(deferredHolder),
          deferredHolder,
          deferredSlot.second,
          suppressed.id,
          routeOf(deferredTarget),
          deferredTarget,
        ],
      )
    ).rows;
  const deferredOutward = await deferredCopies();
  expect(deferredOutward.map(({ side }) => side)).toEqual(['out']);
  await request('DELETE', `/v1/subjects/${deferredHolder}/candidates/${deferredSlot.second}`);
  const independentSession = await independentSlot.update();
  expect(independentSession).toBeString();
  const independentOrigin = await latestOrigin();
  expect(independentOrigin.position).toBeGreaterThan(deferredOrigin.position);
  const deferredRows = async () =>
    (
      await f.admin.query<{ position: string; revision: string }>(
        `SELECT deferred_position::text AS position, wake_revision::text AS revision
     FROM semantic.relation_publication_scan_deferred WHERE (partition_no, origin_epoch, origin_position) = ($1,$2,$3)`,
        scanInput,
      )
    ).rows;
  const sparseRestart = linkProjection(f.pool, nativeRepair, { repairSteps: 8 });
  await advanceUntil(sparseRestart, 'complete', independentOrigin);
  expect(await deferredRows()).toEqual([{ position: String(deferredOrigin.position), revision: '0' }]);
  const deferredScopes = await f.admin.query<{ subject_id: string }>(
    `SELECT subject_id::text FROM semantic.relation_publication_scan_subject
     WHERE (partition_no, origin_epoch, origin_position, deferred_position) = ($1,$2,$3,$4)`,
    [...scanInput, String(deferredOrigin.position)],
  );
  expect(new Set(deferredScopes.rows.map(({ subject_id }) => subject_id))).toEqual(
    new Set([deferredHolder, deferredTarget]),
  );
  expect(await readRelationPublication(f.admin, deferredOrigin)).toMatchObject({
    phase: 'projected',
    repair_page: deferredPage,
  });
  expect(await deferredCopies()).toEqual(deferredOutward);
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  const [independentSlotEvent] = (
    await f.admin.query<{ event_seq: number }>(
      'SELECT event_seq FROM core.outbox WHERE partition_no=$1 AND position=$2 AND type=$3',
      [partition, independentOrigin.position.toString(), LINKS_CHANGED],
    )
  ).rows;
  expect(
    await observeSemanticLinkOutboxReadiness(f.pool, {
      artifactType: 'outbox-event/v1',
      partitionNo: partition,
      position: independentOrigin.position,
      eventSeq: independentSlotEvent!.event_seq,
    }),
  ).toEqual({ ready: false, gap: 'semantic-link-projection-pending' });
  expect(await readRelationPublication(f.admin, dependentOrigin)).toMatchObject({ phase: 'queued' });
  expect(await readRelationPublication(f.admin, withdrawalOrigin)).toMatchObject({
    phase: 'projected',
    generation: withdrawalWork.generation,
    repair_page: withdrawalWork.repair_page,
  });
  // A fresh worker can park on the retained dependency without replaying the completed publication.
  expect(await blockedHomes(linkProjection(f.pool, nativeRepair))).toEqual(new Set([partition]));
  const independentMirrors = await f.admin.query<{ side: string; context: string }>(
    `SELECT 'out' AS side, context_id::text AS context FROM semantic.outbound_link
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3 AND present
     UNION ALL SELECT 'in', context_id::text FROM semantic.inbound_link
       WHERE route=$4 AND subject_id=$5 AND statement_id=$3 AND source_subject_id=$2 AND present`,
    [routeOf(independent), independent, independentSlot.second, routeOf(independentTarget), independentTarget],
  );
  expect(independentMirrors.rows).toHaveLength(4);
  expect(independentMirrors.rows).toEqual(
    expect.arrayContaining(
      ['in', 'out'].flatMap((side) => [GLOBAL_CONTEXT, suppressed.id].map((context) => ({ side, context }))),
    ),
  );
  const [certificate] = (
    await f.admin.query<{ through: string }>(
      `SELECT through_position::text AS through FROM semantic.relation_publication_scan
       WHERE (partition_no, origin_epoch, origin_position) = ($1,$2,$3)`,
      scanInput,
    )
  ).rows;
  expect(certificate?.through).toBe(String(independentOrigin.position));
  const readRelated = async (path: string, session: string) => {
    const result = await f.call(
      'GET',
      `${path}?property=${encodeURIComponent(property)}`,
      'owner',
      undefined,
      undefined,
      session,
    );
    f.status(result, 200);
    return result;
  };
  const forwardRoute = `/v1/subjects/${independent}/relations`;
  const reverseRoute = `/v1/subjects/${independentTarget}/links`;
  let coverageReads = 0;
  const forward = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _operands, dispatch) {
        if (sql.includes('semantic.relation_publication_scan_subject AS dependency')) coverageReads++;
        return dispatch();
      },
    },
    () => readRelated(forwardRoute, independentSession!),
  );
  expect(coverageReads).toBe(2);
  expect(forward.body.freshness.caught_up).toBe(true);
  expect(forward.body.relations).toMatchObject([
    { target: independentTarget, statement: { id: independentSlot.second } },
  ]);
  const echoedSession = forward.headers.get('rezics-session-token');
  expect(echoedSession).toBeString();
  const inverse = await readRelated(reverseRoute, echoedSession!);
  expect(inverse.body.freshness.caught_up).toBe(true);
  expect(inverse.body.links).toMatchObject([{ subject: independent, statement: independentSlot.second }]);
  const blocked = await readRelated(`/v1/subjects/${target}/links`, independentSession!);
  expect(blocked.body.freshness.caught_up).toBe(false);
  const deferredForward = `/v1/subjects/${deferredHolder}/relations`;
  const deferredReverse = `/v1/subjects/${deferredTarget}/links`;
  expect((await readRelated(deferredForward, deferredSession!)).body.freshness.caught_up).toBe(false);
  expect((await readRelated(deferredReverse, deferredSession!)).body.freshness.caught_up).toBe(false);
  const restoredDeferred = await f.call(
    'POST',
    `/v1/subjects/${deferredHolder}/candidates/${deferredSlot.second}:restoreDeleted`,
    'owner',
    {},
  );
  f.status(restoredDeferred, 200);
  const restoredDeferredSession = restoredDeferred.headers.get('rezics-session-token');
  expect(restoredDeferredSession).toBeString();
  expect(await deferredRows()).toEqual([{ position: String(deferredOrigin.position), revision: '1' }]);
  const deferredRestart = linkProjection(f.pool, nativeRepair, { repairSteps: 8 });
  expect(await blockedHomes(deferredRestart)).toEqual(new Set());
  await advanceUntil(deferredRestart, 'complete', deferredOrigin);
  expect(await deferredRows()).toEqual([]);
  const resumedCopies = await deferredCopies();
  expect(resumedCopies.map(({ side }) => side)).toEqual(['in', 'out']);
  expect(resumedCopies[1]).toEqual(deferredOutward[0]);
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  expect((await readRelated(deferredForward, deferredSession!)).body.freshness.caught_up).toBe(true);
  expect((await readRelated(deferredReverse, deferredSession!)).body.freshness.caught_up).toBe(true);
  await deferredRestart.run(partition);
  expect((await readRelated(deferredForward, restoredDeferredSession!)).body.freshness.caught_up).toBe(false);
  const [deferredEvent] = (
    await f.admin.query<{ event_seq: number }>(
      'SELECT event_seq FROM core.outbox WHERE partition_no=$1 AND position=$2 AND type=$3',
      [partition, String(deferredOrigin.position), LINKS_CHANGED],
    )
  ).rows;
  expect(
    await observeSemanticLinkOutboxReadiness(f.pool, {
      artifactType: 'outbox-event/v1',
      partitionNo: partition,
      position: deferredOrigin.position,
      eventSeq: deferredEvent!.event_seq,
    }),
  ).toEqual({ ready: false, gap: 'semantic-link-projection-pending' });

  const readIdentityRefresh = async () =>
    (
      await f.admin.query<{
        through: string;
        basis: [number, string];
        refresh: { after: string } | null;
        barrier: boolean;
      }>(
        `SELECT through_position::text AS through, identity_basis -> ($4::integer::text) AS basis,
                identity_refresh AS refresh, barrier FROM semantic.relation_publication_scan
         WHERE (partition_no, origin_epoch, origin_position) = ($1,$2,$3)`,
        [...scanInput, receiverHome],
      )
    ).rows[0]!;
  // Fill the rest of one page with direct addresses to exercise a restart between keyset pages.
  await f.admin.query(
    `INSERT INTO semantic.relation_publication_scan_subject (partition_no, origin_epoch, origin_position, subject_id)
     SELECT $1,$2,$3,subject_id FROM unnest($4::uuid[]) AS wanted(subject_id)`,
    [...scanInput, Array.from({ length: 65 }, () => newId(routeOf(independentTarget)!))],
  );
  const beforeRefresh = await readIdentityRefresh();
  await mergeReceiver(unrelated, survivor);
  expect((await readRelated(forwardRoute, independentSession!)).body.freshness.caught_up).toBe(false);
  expect(await blockedHomes()).toEqual(new Set());
  await retried.run(partition);
  const midway = await readIdentityRefresh();
  expect(midway.refresh?.after).toBeString();
  expect(midway.basis).toEqual(beforeRefresh.basis);
  expect((await readRelated(reverseRoute, echoedSession!)).body.freshness.caught_up).toBe(false);
  await linkProjection(f.pool, nativeRepair, { repairSteps: 8 }).run(partition);
  const afterRefresh = await readIdentityRefresh();
  expect(afterRefresh).toMatchObject({ through: beforeRefresh.through, barrier: false, refresh: null });
  expect(BigInt(afterRefresh.basis[1])).toBeGreaterThan(BigInt(beforeRefresh.basis[1]));
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  expect((await readRelated(forwardRoute, independentSession!)).body.freshness.caught_up).toBe(true);
  expect((await readRelated(reverseRoute, echoedSession!)).body.freshness.caught_up).toBe(true);

  const ordinary = await f.call('DELETE', `/v1/subjects/${independent}/candidates/${independentSlot.second}`, 'owner');
  f.status(ordinary, 200);
  const ordinarySession = ordinary.headers.get('rezics-session-token');
  expect(ordinarySession).toBeString();
  const pastCertificate = await readRelated(forwardRoute, ordinarySession!);
  expect(pastCertificate.body.freshness.caught_up).toBe(false);
  expect(pastCertificate.body.relations).toEqual([]);
  const currentPosition = async () =>
    (
      await f.admin.query<{ position: string }>('SELECT position::text FROM core.partition WHERE partition_no=$1', [
        partition,
      ])
    ).rows[0]!.position;
  const ordinaryPosition = await currentPosition();
  const readOrdinaryReceipts = async (position = ordinaryPosition) =>
    (
      await f.admin.query<{ page_key: string; receiver_transaction_id: string }>(
        `SELECT page_key, receiver_transaction_id::text FROM semantic.ordinary_link_delivery
       WHERE (partition_no, origin_epoch, origin_position) = ($1,$2,$3) ORDER BY page_key`,
        [partition, withdrawalOrigin.epoch, position],
      )
    ).rows;
  const ordinaryRelay = linkProjection(f.pool, nativeRepair, { repairSteps: 8 });
  expect(await blockedHomes(ordinaryRelay)).toEqual(new Set());
  const interruptOrdinaryDelivery = async (relay: ReturnType<typeof linkProjection>) => {
    const stoppedBeforeInbound = new Error('Interrupted ordinary delivery before the inward upsert');
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, _operands, dispatch) {
            if (sql.includes('INSERT INTO semantic.inbound_link (')) throw stoppedBeforeInbound;
            return dispatch();
          },
        },
        async () => {
          for (let turn = 0; turn < 16; turn++) await relay.run(partition);
        },
      ),
    ).rejects.toBe(stoppedBeforeInbound);
  };
  await interruptOrdinaryDelivery(ordinaryRelay);
  const [ordinaryOutward] = await readOrdinaryReceipts();
  expect(ordinaryOutward?.page_key).toBe(`out:${routeOf(independent)}:0`);
  expect(await readOrdinaryReceipts()).toHaveLength(1);
  let repeatedOutbound = 0;
  const restartedOrdinary = linkProjection(f.pool, nativeRepair, { repairSteps: 8 });
  await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _operands, dispatch) {
        if (sql.includes('INSERT INTO semantic.outbound_link (')) repeatedOutbound++;
        return dispatch();
      },
    },
    async () => {
      for (let turn = 0; turn < 16; turn++) {
        await restartedOrdinary.run(partition);
        if ((await readOrdinaryReceipts()).some(({ page_key }) => page_key === 'complete')) return;
      }
      throw new Error('Ordinary receipt did not complete after restarting the relay');
    },
  );
  expect(repeatedOutbound).toBe(0);
  const ordinaryReceipts = await readOrdinaryReceipts();
  expect(ordinaryReceipts.map(({ page_key }) => page_key)).toEqual([
    'complete',
    `in:${partitionOf(routeOf(independentTarget)!)}:0`,
    ordinaryOutward!.page_key,
  ]);
  expect(ordinaryReceipts.at(-1)).toEqual(ordinaryOutward);
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  expect((await readRelated(forwardRoute, ordinarySession!)).body.freshness.caught_up).toBe(true);

  // The target's rename walks an empty inverse. The sparse scan must
  // repair that stale key before certifying both pages behind this wait.
  const signed = createPool(process.env.DATABASE_URL!, { pipeline: true });
  try {
    const birth = await signedLinkBirth(signed, [partition]);
    const book = birth.books[0]!;
    const order = await birth.rename();
    await f.caughtUp(birth.target);
    const readBirth = () => readOrdinaryReceipts(book.position);
    expect(await readBirth()).toEqual([
      { page_key: `out:${routeOf(book.id)}:0`, receiver_transaction_id: book.attempt },
    ]);
    const interrupted = new Error('Rollback the sparse target refresh');
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            const result = await dispatch();
            if (sql.includes('INSERT INTO semantic.outbound_link (')) throw interrupted;
            return result;
          },
        },
        async () => {
          for (let turn = 0; turn < 16; turn++) await restartedOrdinary.run(partition);
        },
      ),
    ).rejects.toBe(interrupted);
    const physical = await readBirth();
    expect(physical.map((page) => page.page_key)).toEqual([
      `in:${partitionOf(routeOf(birth.target)!)}:0`,
      `out:${routeOf(book.id)}:0`,
    ]);
    const resume = linkProjection(f.pool, nativeRepair, { repairSteps: 8 });
    for (let turn = 0; turn < 16 && (await readBirth()).length < 3; turn++) await resume.run(partition);
    expect(await readBirth()).toEqual([expect.objectContaining({ page_key: 'complete' }), ...physical]);
    expect(
      (
        await f.admin.query(
          `SELECT l.order_key,l.target_revision,n.value::int AS members
       FROM semantic.outbound_link l JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
       WHERE (l.route,l.subject_id,l.target_subject_id)=($1,$2,$3) AND l.present`,
          [routeOf(book.id), book.id, birth.target],
        )
      ).rows,
    ).toEqual([{ order_key: order, target_revision: 2, members: 1 }]);
    expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  } finally {
    await signed.end();
  }

  await request('POST', `/v1/subjects/${independent}/candidates/${independentSlot.second}:restoreDeleted`, {});
  const restorePosition = await currentPosition();
  await interruptOrdinaryDelivery(restartedOrdinary);
  const [restoredOutward] = await readOrdinaryReceipts(restorePosition);
  expect(restoredOutward?.page_key).toBe(ordinaryOutward!.page_key);
  expect(await readOrdinaryReceipts(restorePosition)).toHaveLength(1);
  await mergeReceiver(independentTarget, ordinarySurvivor);
  for (let turn = 0; turn < 4 && !(await readIdentityRefresh()).barrier; turn++) await restartedOrdinary.run(partition);
  expect((await readIdentityRefresh()).barrier).toBe(true);
  expect(await readOrdinaryReceipts(restorePosition)).toEqual([restoredOutward!]);
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  const survivorCopy = async () =>
    (
      await f.admin.query<{ recorded_transaction_id: string; committed: boolean }>(
        `SELECT link.recorded_transaction_id::text, EXISTS (
           SELECT FROM semantic.erasure_source_commit AS native
           WHERE native.partition_no = link.route / 16 AND native.transaction_id = link.recorded_transaction_id
         ) AS committed FROM semantic.inbound_link AS link
         WHERE route=$1 AND subject_id=$2 AND source_subject_id=$3 AND statement_id=$4 AND context_id=$5 AND present`,
        [routeOf(ordinarySurvivor), ordinarySurvivor, independent, independentSlot.second, GLOBAL_CONTEXT],
      )
    ).rows;
  expect(await survivorCopy()).toEqual([]);
  f.setNow(new Date(f.clock().getTime() + 30 * 86_400_000));
  const retention = f.retention();
  for (let page = 0; (await sourceStates()).get(original) !== 'withdrawn' && page < 16; page++)
    await retention.step({ partition, limit: 2, key: randomUUID() });
  const withdrawn = await sourceStates();
  expect(withdrawn.get(original)).toBe('withdrawn');
  expect(withdrawn.get(replacement)).toBe('available');
  expect(await blockedHomes()).toEqual(new Set());
  await minimizeRelationPayloads(withdrawalOrigin);
  await expect(applyRelationProjection(f.pool, repairEnvelope(true), attempt)).rejects.toBeInstanceOf(
    RelationPublicationSourceUnavailableError,
  );
  expect(await suppressedMirrors(original)).toEqual(['out']);

  async function memberRows(candidate: string) {
    const { rows } = await f.admin.query<{ side: string; context: string; present: boolean }>(
      `SELECT 'out' AS side, context_id::text AS context, present FROM semantic.outbound_link
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3
       UNION ALL SELECT 'in', context_id::text, present FROM semantic.inbound_link
       WHERE route=$4 AND subject_id=$5 AND source_subject_id=$2 AND statement_id=$3 ORDER BY side, context`,
      [route, subject, candidate, routeOf(target), target],
    );
    return rows;
  }
  expect(await memberRows(original)).toEqual(
    expect.arrayContaining([
      { side: 'in', context: GLOBAL_CONTEXT, present: true },
      { side: 'out', context: suppressed.id, present: true },
    ]),
  );
  const readReceipts = async () =>
    (
      await f.admin.query<{ receiver_partition: number; through_key: string; inbound: boolean; native: boolean }>(
        `SELECT receipt.receiver_partition, receipt.through_key::text, receipt.inbound,
           committed.transaction_id IS NOT NULL AS native
         FROM semantic.relation_publication_withdrawal_receipt receipt
         LEFT JOIN semantic.erasure_source_commit committed ON (committed.partition_no, committed.epoch,
           committed.position, committed.transaction_id) = (receipt.receiver_partition, receipt.receiver_epoch,
           receipt.receiver_position, receipt.receiver_transaction_id)
         WHERE (receipt.partition_no,receipt.origin_epoch,receipt.origin_position,receipt.candidate_id)=($1,$2,$3,$4)
         ORDER BY receipt.inbound, receipt.through_key, receipt.through_route, receipt.delivery_no`,
        [partition, withdrawalOrigin.epoch, withdrawalOrigin.position.toString(), original],
      )
    ).rows;
  await retried.run(partition);
  await retried.run(partition);
  const frozenWithdrawal = (await readRelationPublication(f.admin, withdrawalOrigin))!.withdrawal;
  expect(frozenWithdrawal).toMatchObject({ candidate: original, page: { next: 0 } });
  const lostAck = new Error('Interrupted after the receiving withdrawal commit');
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _operands, dispatch) {
          if (sql.includes('INSERT INTO semantic.relation_publication_withdrawal_receipt')) throw lostAck;
          return dispatch();
        },
      },
      () => retried.run(partition),
    ),
  ).rejects.toBe(lostAck);
  expect(await readReceipts()).toEqual([]);
  expect(await readRelationPublication(f.admin, withdrawalOrigin)).toMatchObject({
    phase: 'projected',
    withdrawal: frozenWithdrawal,
    repair_page: withdrawalWork.repair_page,
  });
  expect(await checkpoint()).toBe(withdrawalOrigin.position - 1n);
  const withdrawalRestart = linkProjection(f.pool, repair);
  await withdrawalRestart.run(partition);
  const firstReceipt = await readReceipts();
  expect(firstReceipt).toHaveLength(1);
  expect(firstReceipt[0]!.native).toBe(true);
  await advanceUntil(withdrawalRestart, 'complete', withdrawalOrigin);
  const receipts = await readReceipts();
  expect(receipts.every(({ native }) => native)).toBe(true);
  expect(new Set(receipts.map(({ receiver_partition }) => receiver_partition))).toEqual(
    new Set([partition, partitionOf(routeOf(target)!), partitionOf(routeOf(former)!)]),
  );
  expect(new Set(receipts.filter(({ inbound }) => inbound).map(({ through_key }) => through_key)).size).toBe(2);
  expect(await readRelationPublication(f.admin, withdrawalOrigin)).toMatchObject({
    withdrawal: null,
    withdrawn_candidates: [original],
    repair_exhausted: true,
    origin_input: null,
  });
  expect(await checkpoint()).toBe(withdrawalOrigin.position);
  expect(await globalMembership()).toEqual([]);
  expect(await memberRows(original)).toEqual([]);
  expect(await historicalMembers()).toEqual({ present: 0, inactive: 0 });
  expect(
    (
      await f.admin.query(
        `SELECT FROM semantic.relation_publication_scan_subject
         WHERE (partition_no, origin_epoch, origin_position) = ($1,$2,$3)`,
        scanInput,
      )
    ).rowCount,
  ).toBe(0);
  await f.caughtUp(subject);
  expect(await readOrdinaryReceipts()).toEqual([]);
  expect(await readOrdinaryReceipts(restorePosition)).toEqual([]);
  const restoredCopies = await f.admin.query<{ side: string; transaction_id: string }>(
    `SELECT 'out' AS side, recorded_transaction_id::text AS transaction_id FROM semantic.outbound_link
       WHERE route=$1 AND subject_id=$2 AND statement_id=$3 AND context_id=$6 AND present
     UNION ALL SELECT 'in', recorded_transaction_id::text FROM semantic.inbound_link
       WHERE route=$4 AND subject_id=$5 AND source_subject_id=$2 AND statement_id=$3 AND context_id=$6 AND present
     ORDER BY side`,
    [
      routeOf(independent),
      independent,
      independentSlot.second,
      routeOf(ordinarySurvivor),
      ordinarySurvivor,
      GLOBAL_CONTEXT,
    ],
  );
  expect(restoredCopies.rows).toHaveLength(2);
  expect(restoredCopies.rows[0]?.transaction_id).not.toBe(restoredOutward!.receiver_transaction_id);
  expect(await survivorCopy()).toEqual([
    { recorded_transaction_id: restoredCopies.rows[0]!.transaction_id, committed: true },
  ]);
  expect(restoredCopies.rows[1]).toEqual({ side: 'out', transaction_id: restoredOutward!.receiver_transaction_id });
  expect(await readRelationPublication(f.admin, dependentOrigin)).toMatchObject({ phase: 'complete' });
  expect(await checkpoint()).toBeGreaterThanOrEqual(independentOrigin.position);
  await applyRelationProjection(f.pool, repairEnvelope(false));
  await applyRelationProjection(f.pool, [historicalCopy]);
  const replayed = await f.admin.query<{ copies: number }>(
    `SELECT ((SELECT count(*) FROM semantic.outbound_link WHERE subject_id=$1 AND statement_id=$2)
          + (SELECT count(*) FROM semantic.inbound_link WHERE source_subject_id=$1 AND statement_id=$2))::integer AS copies`,
    [subject, original],
  );
  expect(replayed.rows[0]!.copies).toBe(0);
  const oldCount = await f.admin.query<{ value: string }>(
    `SELECT value::text FROM semantic.inbound_link_count
     WHERE route=$1 AND subject_id=$2 AND property=$3 AND filter_value='00000000-0000-0000-0000-000000000000'`,
    [routeOf(former), former, property],
  );
  expect(oldCount.rows).toEqual([{ value: '0' }]);
  expect(await memberRows(replacement)).toEqual(
    expect.arrayContaining([
      { side: 'in', context: overridden.id, present: true },
      { side: 'out', context: overridden.id, present: true },
    ]),
  );

  const compactSnapshot = await f.admin.connect();
  try {
    await compactSnapshot.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await compactSnapshot.query('SELECT count(*) FROM semantic.candidate WHERE route=$1 AND subject_id=$2', [
      route,
      subject,
    ]);
    const expandedLater = await propose('https://example.test/expanded-after-copy-snapshot');
    expect(
      (
        await compactSnapshot.query(
          'SELECT count(*)::integer AS copies FROM semantic.candidate WHERE route=$1 AND subject_id=$2 AND candidate_id=$3',
          [route, subject, expandedLater],
        )
      ).rows[0]!.copies,
    ).toBe(0);
    await request('DELETE', `${candidatePath}/${expandedLater}`);
    f.setNow(new Date(f.clock().getTime() + 30 * 86_400_000));
    const expandedState = async () =>
      (await readRelationPublicationSources(f.pool, withdrawalSource, [expandedLater]))[0]?.state;
    for (let page = 0; (await expandedState()) !== 'withdrawn' && page < 16; page++)
      await retention.step({ partition, limit: 2, key: randomUUID() });
    expect(await expandedState()).toBe('withdrawn');
    await expect(
      compactSnapshot.query('SELECT semantic.relation_source_copy_allowed($1,$2)', [subject, expandedLater]),
    ).rejects.toMatchObject({ code: '40001' });
  } finally {
    await compactSnapshot.query('ROLLBACK');
    compactSnapshot.release();
  }

  const [deletion] = (
    await f.admin.query<{ revision: number; deletion_generation: string }>(
      'SELECT revision,deletion_generation FROM semantic.record_lifecycle WHERE route=$1 AND subject_id=$2 AND candidate_id=$3',
      [route, subject, original],
    )
  ).rows;
  const deps = { pool: f.pool, clock: f.clock };
  const historyContext = { deadline: Date.now() + 30_000 };
  const authority = await prepareRecordPurgeAuthority(
    deps,
    {
      subjectId: subject,
      candidateId: original,
      revision: deletion!.revision,
      documentId: null,
      deletionGeneration: deletion!.deletion_generation,
    },
    historyContext,
  );
  expect(authority).not.toBeNull();
  const history = await prepareRecordHistoryPurge(deps, authority!, historyContext);
  expect(history).not.toBeNull();
  const [nativeSet] = (
    await f.admin.query<{ incarnation: string }>(
      'SELECT incarnation FROM semantic.record_source_set WHERE partition_no=$1 AND transaction_id=$2',
      [partition, laterOrigin.id],
    )
  ).rows;
  const sourceSet = await readSemanticRecordSourceSet(
    deps,
    {
      partition,
      transactionId: laterOrigin.id,
      incarnation: nativeSet!.incarnation,
    },
    historyContext,
  );
  expect(sourceSet).not.toBeNull();
  const encoded = Buffer.from(encodeLocator(laterLocator));
  const minimizeLaterLink = (set = sourceSet!) =>
    runCommand(f.pool, { maintenance: true, partition, clock: f.clock }, async (tx) =>
      noEffect(
        await minimizeHistoryOutbox(
          tx,
          { partition_no: partition, authority: authority!, sourceSet: set },
          encoded,
        ),
      ),
    );
  let gap: string | null = 'record-source-stale';
  for (let page = 0; page < 16 && gap === 'record-source-stale'; page++) {
    await minimizeRecordHistoryPurge(deps, history!, historyContext);
    gap = (await minimizeLaterLink()).value;
  }
  expect(gap).toBe('outbox-effects-not-dispatched');
  const stale = { ...sourceSet!, locator: { ...sourceSet!.locator, incarnation: randomUUID() } };
  expect((await minimizeLaterLink(stale)).value).toBe('record-source-stale');
  const originalLink = (await readCommittedProjectionEnvelope(f.admin, laterOrigin, 64, 'projector'))!.events[
    laterLocator.eventSeq
  ]!;
  expect(originalLink.type).toBe(LINKS_CHANGED);
  const locatorEffect = createSemanticLocatorEffect(f.pool);
  const canonicalEffect = createCanonicalGenerationWakeEffect(f.pool);
  expect(canonicalEffect.types).not.toContain(LINKS_CHANGED);
  const effects = registerEffects(
    [{ ...locatorEffect, types: [LINKS_CHANGED, SEMANTIC_LOCATOR_SCHEDULED] }, canonicalEffect],
    f.pool,
  );
  const relay = effectsRelay(f.pool, effects);
  const enqueue = effects.enqueue;
  const lostEnqueueReply = new Error('Interrupted after enqueuing the relation effects');
  let enqueueInterrupted = false;
  effects.enqueue = async (envelopes) => {
    await enqueue(envelopes);
    if (!enqueueInterrupted && envelopes.some(({ position }) => position === laterOrigin.position)) {
      enqueueInterrupted = true;
      throw lostEnqueueReply;
    }
  };
  await launchWork({ databaseUrl: process.env.DATABASE_URL! });
  try {
    const deadline = Date.now() + 15_000;
    while (gap !== null && Date.now() < deadline) {
      await relay.run(partition).catch((error: unknown) => {
        if (error !== lostEnqueueReply) throw error;
      });
      gap = (await minimizeLaterLink()).value;
      if (gap !== null) await Bun.sleep(25);
    }
    expect(gap).toBeNull();
    expect(enqueueInterrupted).toBe(true);
    const inputs = await f.admin.query<{ consumer: string; coordinate_only: boolean; input: string }>(
      `SELECT receipt.consumer,receipt.coordinate_only,workflow.inputs AS input
       FROM core.history_event_consumer receipt JOIN dbos.workflow_input workflow
         ON workflow.workflow_uuid=receipt.workflow_id
       WHERE (receipt.partition_no,receipt.position,receipt.event_seq)=($1,$2,$3)
       ORDER BY receipt.consumer`,
      [partition, laterOrigin.position.toString(), laterLocator.eventSeq],
    );
    expect(inputs.rows.map(({ consumer }) => consumer)).toEqual(['semantic_erasure_locator']);
    let originalBytes = 0;
    let coordinateBytes = 0;
    for (const { consumer, coordinate_only, input } of inputs.rows) {
      expect(coordinate_only).toBe(true);
      const decoded = JSON.parse(input);
      expect(decoded.json).toEqual([
        consumer,
        {
          source: `urn:rezics:log:${partition}.${laterOrigin.epoch}`,
          sequence: laterOrigin.position.toString().padStart(19, '0'),
          type: LINKS_CHANGED,
        },
      ]);
      originalBytes += Buffer.byteLength(JSON.stringify({ ...decoded, json: [consumer, originalLink] }));
      coordinateBytes += Buffer.byteLength(input);
    }
    expect(coordinateBytes).toBeLessThan(originalBytes);
    console.info(`SEMANTIC_LINK_EFFECT_INPUTS original_bytes=${originalBytes} coordinate_bytes=${coordinateBytes}`);
    expect(
      (
        await f.admin.query(
          'SELECT payload_state,subject,data FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=$3',
          [partition, laterOrigin.position.toString(), laterLocator.eventSeq],
        )
      ).rows,
    ).toEqual([{ payload_state: 'minimized', subject: null, data: {} }]);
    expect((await minimizeLaterLink()).value).toBeNull();
  } finally {
    await shutdownWork();
  }

  // Pending-origin recovery must seek numerically across decimal positions.
  await f.admin.query(
    `INSERT INTO semantic.relation_publication(partition_no,origin_epoch,origin_position,publication_id,dirty_keys,origin_input)
     VALUES ($1,$2,99,$3,2,$5), ($1,$2,100,$4,2,$5)`,
    [partition, withdrawalOrigin.epoch + 1, randomUUID(), randomUUID(), retained!.origin_input],
  );
  expect(await readNextRelationPublication(f.admin, partition)).toMatchObject({ origin_position: '99' });
}, 60_000);
