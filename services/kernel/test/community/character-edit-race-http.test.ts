import { afterAll, expect, test } from 'bun:test';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import type { Candidate } from '../../../../specs/semantic-driver.ts';
import { commandTimingSnapshot, withCommandTiming } from '../../src/command/timing.ts';
import { PARTITIONS, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { replayJourneys, scoreJourneys } from '../performance/support/scheduled-journeys.ts';
import { openGrowthDatabase, seed } from '../support/growth.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
} from './community-driver.ts';
import {
  aliasFact,
  aliasProperty,
  characterRequest,
  createCharacterWork,
  grantCharacterContribution,
  readCharacter,
  selectStatement,
} from './character-journey.ts';
import { adoptCharacter } from './character-realm.ts';
import { communities, seedWorkReferences } from './character-populations.ts';

afterAll(closeCommunityDrivers);

const intensive = process.env.REZICS_CHARACTER_READERSHIP === '1';
const adjacent = process.env.REZICS_CHARACTER_REALMS === 'adjacent';
const offers = intensive ? 360 : 24;
const intervalMs = intensive ? 10 : 25;
const permits = 12;

test('independent editorial submissions race on the observed Global head without copying facts into dependent pages', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner, outsider } = await driver.provision();
  const { system, observer } = communityFixtureRuntime();
  const { characterId, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const inherited = (await adoptCharacter(driver, owner, characterId, 'Readers')).realm.contextId;
  const local = (await adoptCharacter(driver, owner, characterId, 'Local reading')).realm.contextId;
  await selectStatement(driver, characterId, owner, local, statementId);
  const path = `/v1/subjects/${characterId}`;
  const list = () =>
    characterRequest<{ adoption: { head: number }; candidates: Candidate[] }>(driver, {
      actor: subjectOwner,
      method: 'GET',
      path: `${path}/candidates?context=${GLOBAL_CONTEXT}&property=${encodeURIComponent(aliasProperty)}`,
    });
  await grantCharacterContribution(driver, subjectOwner, owner);
  const alternatives: string[] = [];
  for (const text of ['Jia Baoyu', 'Chia Pao-yü']) {
    const { candidate } = await characterRequest<{ candidate: string }>(
      driver,
      {
        actor: owner,
        method: 'POST',
        path: `${path}/candidates`,
        body: { statement: aliasFact(text) },
      },
      201,
    );
    await characterRequest(driver, {
      actor: subjectOwner,
      method: 'POST',
      path: `${path}/candidates/${candidate}:accept`,
      body: { context: GLOBAL_CONTEXT, expected_head: null },
    });
    alternatives.push(candidate);
  }
  await settleJourneyEffects();
  const route = routeOf(characterId)!;
  const subjectHome = partitionOf(route);
  const realmHome = adjacent ? (subjectHome + 1) % PARTITIONS : subjectHome;
  const submit = (candidate: string, head: number) =>
    withCommandTiming(async () => {
      const started = performance.now();
      const response = await driver.request({
        actor: subjectOwner,
        method: 'POST',
        path: `${path}:adopt`,
        key: JSON.stringify(crypto.randomUUID()),
        body: {
          context: GLOBAL_CONTEXT,
          property: aliasProperty,
          mode: 'replace',
          selection: [{ candidate, rank: 'preferred' }],
          expected_head: head,
        },
      });
      const ack = performance.now();
      return {
        candidate,
        status: response.status,
        ack,
        ms: ack - started,
        timing: commandTimingSnapshot(),
        code: ((await response.json()) as { code?: string }).code,
      };
    });
  const snapshot = async () =>
    (
      await queryCommunityDatabase<{
        character: number;
        otherRevisions: number;
        realms: number;
        links: number;
        events: number;
        discoveryWakes: number;
        frontierJobs: number;
        frontierOpen: number;
        witnessesPending: number;
      }>(
        `SELECT (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$1::uuid) AS character,
      (SELECT count(*)::int FROM semantic.revision WHERE subject_id<>$1::uuid) AS "otherRevisions",
      (SELECT count(*)::int FROM community.publication WHERE subject_id=$1::uuid) AS realms,
      (SELECT count(*)::int FROM semantic.inbound_link WHERE subject_id=$1::uuid AND present) AS links,
      (SELECT count(*)::int FROM core.outbox WHERE subject=$1::text) AS events,
      (SELECT count(*)::int FROM core.outbox WHERE type='com.rezics.community.realm-discovery.invalidated.v1'
          AND data->'target'->>'kind'='realm') AS "discoveryWakes",
      (SELECT count(*)::int FROM dbos.workflow_status
          WHERE workflow_uuid LIKE 'fx:%:community_realm_dependency_frontiers') AS "frontierJobs",
      (SELECT count(*)::int FROM core.history_event_consumer
          WHERE consumer='community_realm_dependency_frontiers' AND state='open') AS "frontierOpen",
      (SELECT count(*)::int FROM community.realm_discovery_tuple_witness WHERE state<>'ready') AS "witnessesPending"`,
        [characterId],
      )
    )[0]!;
  const round = async (extra: number) => {
    const before = await snapshot();
    expect(before.realms).toBe(2 + extra);
    expect(before.links).toBeGreaterThanOrEqual(1 + extra);
    const { adoption } = await list();
    const prior = await readCharacter(driver, characterId);
    expect(prior.statements[aliasProperty]!.map(({ id }) => id)).toEqual([statementId]);
    let confirmed: string | undefined;
    const readings: { start: number; end: number; id: string; context: string }[] = [];
    let active = 0;
    let peak = 0;
    // Diagnostic arrivals, independent of completion. Keep every offer in the score.
    const plan = Array.from({ length: offers }, (_, i) => {
      const context = i % 3 === 0 ? GLOBAL_CONTEXT : i % 3 === 1 ? inherited : local;
      return {
        name: context === GLOBAL_CONTEXT ? 'Global guest' : context === inherited ? 'Inherited guest' : 'Local owner',
        dueMs: intervalMs * i,
        budgetMs: 100,
        run: async () => {
          const start = performance.now();
          const expected = confirmed;
          peak = Math.max(peak, ++active);
          try {
            const subject = await readCharacter(
              driver,
              characterId,
              context === local ? owner : null,
              context,
              context === local ? 'en' : 'zh-Hant',
            );
            const facts = subject.statements[aliasProperty]!;
            expect(facts).toHaveLength(1);
            expect(facts[0]!.references).toEqual(prior.statements[aliasProperty]![0]!.references);
            if (context === local) expect(facts[0]!.id).toBe(statementId);
            else if (expected) expect(facts[0]!.id).toBe(expected);
            readings.push({ start, end: performance.now(), id: facts[0]!.id, context });
          } finally {
            active--;
          }
        },
      };
    });
    const offset = observer.records.length;
    const startCpu = process.cpuUsage();
    const startWall = performance.now();
    const observed = replayJourneys(plan, 25, permits);
    // On the high-readership run collect the standing reading first. Keep arrivals
    // running during the two edits and leave two thirds of the window for readers.
    if (intensive) await Bun.sleep(Math.max(0, startWall + (offers * intervalMs) / 3 - performance.now()));
    const editAtMs = performance.now() - startWall;
    const choices = await Promise.all(
      alternatives.map(async (candidate) => {
        const result = await submit(candidate, adoption.head);
        if (result.status === 200) confirmed = candidate;
        return result;
      }),
    );
    const rows = await observed;
    const wallMs = performance.now() - startWall;
    const cpu = process.cpuUsage(startCpu);
    const appCpuMs = (cpu.system + cpu.user) / 1000;
    const occupiedMs = rows.reduce(
      (total, row) =>
        row.completedMs === null || row.dispatchedMs === null ? total : total + row.completedMs - row.dispatchedMs,
      0,
    );
    const sql = observer.records.length - offset;
    const score = scoreJourneys(rows);
    const first = choices.find(({ status }) => status === 200);
    const stale = choices.find(({ status }) => status === 409);
    const observedFacts = [GLOBAL_CONTEXT, inherited, local].map((context) => {
      const seen = readings.filter((item) => item.context === context);
      const after = first ? seen.filter(({ start }) => start >= first.ack) : [];
      return {
        context,
        seen: seen.length,
        original: seen.filter(({ id }) => id === statementId).length,
        afterAck: after.length,
        firstPostAckMs: after.length ? Math.min(...after.map(({ end }) => end - first!.ack)) : null,
      };
    });
    console.info(
      'character-conflict',
      JSON.stringify({
        extra,
        subjectHome,
        realmHome,
        offers,
        intervalMs,
        editAtMs,
        score,
        sql,
        choices,
        observedFacts,
        permits,
        peak,
        wallMs,
        appCpuMs,
        occupiedMs,
        occupancy: occupiedMs / (permits * wallMs),
        observations: rows.map(({ name, dueMs, dispatchedMs, completedMs, error }) => [
          name,
          dueMs,
          dispatchedMs,
          completedMs,
          error ?? null,
        ]),
      }),
    );
    expect(rows).toHaveLength(offers);
    expect(peak).toBeLessThanOrEqual(permits);
    expect(rows.flatMap(({ error }) => (error ? [error] : []))).toEqual([]);
    expect(first).toBeDefined();
    expect(stale?.code).toBe('stale_editorial_head');
    for (const { start, id, context } of readings) {
      if (context === local) expect(id).toBe(statementId);
      else if (start >= first!.ack) expect(id).toBe(first!.candidate);
      else expect([statementId, first!.candidate]).toContain(id);
    }
    const witness = (submitted: Awaited<ReturnType<typeof submit>>) =>
      Promise.all(
        [GLOBAL_CONTEXT, inherited, local].map(async (context) => {
          const subject = await readCharacter(driver, characterId, outsider, context);
          const ids = subject.statements[aliasProperty]!.map(({ id }) => id);
          expect(ids).toEqual([context === local ? statementId : submitted.candidate]);
          return { context, id: ids[0], afterAckMs: performance.now() - submitted.ack };
        }),
      );
    const winnerWitness = await witness(first!);
    // A fresh human decision against the actual winner is a different command.
    const recovery = performance.now();
    const current = await list();
    expect(current.adoption.head).toBe(adoption.head + 1);
    expect(current.candidates.find(({ id }) => id === first!.candidate)?.rank).toBe('preferred');
    expect(current.candidates.find(({ id }) => id === stale!.candidate)?.decision).toBe('accepted');
    const recoveryOffset = observer.records.length;
    const resolved = await submit(stale!.candidate, current.adoption.head);
    const recoverySql = observer.records.length - recoveryOffset;
    expect(resolved.status).toBe(200);
    const recoveryWitness = await witness(resolved);
    const work = await readCharacter(driver, workId);
    expect(work.statements['schema:character']![0]!.value.content).toBe(characterId);
    const drainStart = performance.now();
    const effects = await settleJourneyEffects();
    const drainMs = performance.now() - drainStart;
    const after = await snapshot();
    console.info(
      'character-freshness',
      JSON.stringify({
        extra,
        before,
        after,
        recoveryMs: resolved.ack - recovery,
        adoptionMs: resolved.ms,
        recoverySql,
        recoveryTiming: resolved.timing,
        winnerWitness,
        recoveryWitness,
        drainMs,
        effects,
      }),
    );
    expect(after).toMatchObject({
      character: before.character + 2,
      otherRevisions: before.otherRevisions,
      realms: before.realms,
      links: before.links,
    });
  };
  await round(0);
  const head = (await list()).adoption.head;
  expect((await submit(statementId, head)).status).toBe(200);
  await settleJourneyEffects();
  const db = await openGrowthDatabase(system.database.pool.options.connectionString!);
  try {
    await seed(
      db,
      {
        name: 'linked Character conflict',
        hotPartition: realmHome,
        hotShare: 1,
        rows: ({ route: r }) => communities(route, characterId, r, owner.id),
      },
      { from: 0, to: 4096 },
    );
    await seedWorkReferences(db, route, characterId, { from: 0, to: 4096 });
  } finally {
    await db.close();
  }
  // Keep the seed's user-facing projections out of the reader and editor clock.
  // The native background producer can still be publishing Realm provenance.
  const start = performance.now();
  const before = await snapshot();
  const effects = await settleJourneyEffects();
  console.info(
    'character-seed',
    JSON.stringify({
      subjectHome,
      realmHome,
      before,
      after: await snapshot(),
      drainMs: performance.now() - start,
      effects,
    }),
  );
  await round(4096);
}, 300_000);
