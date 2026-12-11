import { afterAll, expect, test } from 'bun:test';
import type { Candidate } from '../../../../specs/semantic-driver.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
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
import { adjustReferenceCount, communities, references } from './character-populations.ts';

afterAll(closeCommunityDrivers);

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
  await driver.settle();
  const submit = async (candidate: string, head: number) => {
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
      code: ((await response.json()) as { code?: string }).code,
    };
  };
  const snapshot = async () =>
    (
      await queryCommunityDatabase<{
        character: number;
        otherRevisions: number;
        realms: number;
        links: number;
        events: number;
      }>(
        `SELECT (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$1::uuid) AS character,
      (SELECT count(*)::int FROM semantic.revision WHERE subject_id<>$1::uuid) AS "otherRevisions",
      (SELECT count(*)::int FROM community.publication WHERE subject_id=$1::uuid) AS realms,
      (SELECT count(*)::int FROM semantic.inbound_link WHERE subject_id=$1::uuid AND present) AS links,
      (SELECT count(*)::int FROM core.outbox WHERE subject=$1::text) AS events`,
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
    const readings: { start: number; id: string }[] = [];
    // Diagnostic arrivals, independent of completion. Keep every offer in the score.
    const plan = Array.from({ length: 24 }, (_, i) => {
      const context = i % 3 === 0 ? GLOBAL_CONTEXT : i % 3 === 1 ? inherited : local;
      return {
        name: context === GLOBAL_CONTEXT ? 'Global guest' : context === inherited ? 'Inherited guest' : 'Local owner',
        dueMs: 25 * i,
        budgetMs: 100,
        run: async () => {
          const start = performance.now();
          const expected = confirmed;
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
          else {
            if (expected) expect(facts[0]!.id).toBe(expected);
            readings.push({ start, id: facts[0]!.id });
          }
        },
      };
    });
    const offset = observer.records.length;
    const observed = replayJourneys(plan, 25, 12);
    const choices = await Promise.all(
      alternatives.map(async (candidate) => {
        const result = await submit(candidate, adoption.head);
        if (result.status === 200) confirmed = candidate;
        return result;
      }),
    );
    const rows = await observed;
    const sql = observer.records.length - offset;
    const score = scoreJourneys(rows);
    const first = choices.find(({ status }) => status === 200);
    const stale = choices.find(({ status }) => status === 409);
    console.info('character-conflict', JSON.stringify({ extra, score, sql, choices, rows }));
    expect(rows.flatMap(({ error }) => (error ? [error] : []))).toEqual([]);
    expect(first).toBeDefined();
    expect(stale?.code).toBe('stale_editorial_head');
    for (const { start, id } of readings) {
      if (start >= first!.ack) expect(id).toBe(first!.candidate);
      else expect([statementId, first!.candidate]).toContain(id);
    }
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
    const visible = await Promise.all(
      [GLOBAL_CONTEXT, inherited, local].map(async (context) => {
        const subject = await readCharacter(driver, characterId, outsider, context);
        expect(subject.statements[aliasProperty]!.map(({ id }) => id)).toEqual([
          context === local ? statementId : resolved.candidate,
        ]);
        return performance.now() - resolved.ack;
      }),
    );
    const work = await readCharacter(driver, workId);
    expect(work.statements['schema:character']![0]!.value.content).toBe(characterId);
    const drainStart = performance.now();
    await driver.settle();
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
        firstAfterAckMs: visible,
        drainMs,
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
  await driver.settle();
  const route = routeOf(characterId)!;
  const db = await openGrowthDatabase(system.database.pool.options.connectionString!);
  try {
    await seed(
      db,
      {
        name: 'linked Character conflict',
        hotPartition: partitionOf(route),
        hotShare: 1,
        rows: ({ route: r }) => ({
          ...communities(route, characterId, r, owner.id),
          ...references(route, characterId, r),
        }),
        finish: adjustReferenceCount(route, characterId),
      },
      { from: 0, to: 4096 },
    );
  } finally {
    await db.close();
  }
  await round(4096);
}, 300_000);
