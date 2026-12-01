import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../../src/access/gates/catalogue.ts';
import { lockNativeEconomyAdmission } from '../../../src/access/gates/economy-admission.ts';
import { createEconomyLedger, type EconomyDatabase } from '../../../src/economy/ledger.ts';
import type { PredictionObservation } from '../../../src/economy/prediction/contract.ts';
import { createPredictionStore } from '../../../src/economy/prediction/store.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { bookFixtureDatabase } from './book-reconciliation-native.ts';

export const assetId = 'earned-test-credit';
export const sourceId = 'fixture-events-v1';
export const marketId = 'fixture-race';
export const matchId = 'one-match';

export function ok<T>(value: { kind: 'ok'; value: T } | { kind: string }): T {
  if (value.kind !== 'ok' || !('value' in value)) throw new Error(`Unexpected fixture result: ${value.kind}`);
  return value.value;
}

export function observation(suffix: string, observedOutcome: PredictionObservation['observedOutcome']) {
  const body = JSON.stringify({ event: 'fixture-race', suffix, officialResult: observedOutcome });
  return {
    marketId,
    sourceId,
    observationId: `result-${suffix}`,
    sourceSha256: createHash('sha256').update(body).digest('hex'),
    sourceSnapshot: body,
    sourceReference: `race-final/${suffix}`,
    observedOutcome,
  };
}

export async function predictionFixture(pool: Pool, collateralCap = '40') {
  const database = bookFixtureDatabase(pool);
  async function grant(accountId: string) {
    await pool.query(
      `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
       VALUES (0, $1, $2, 'identity', 'gate:economy', tstzrange(clock_timestamp(), NULL, '[)'), $3)`,
      [GLOBAL_CONTEXT.id, accountId, crypto.randomUUID()],
    );
  }

  async function revoke(accountId: string) {
    await pool.query(
      `UPDATE access.resource_grant SET valid = tstzrange(lower(valid), clock_timestamp(), '[)')
       WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'`,
      [GLOBAL_CONTEXT.id, accountId],
    );
  }

  const bookId = `test:prediction-${crypto.randomUUID()}`;
  const no = newId(0x6d10);
  const yes = newId(0x6d20);
  const viewer = newId(0x6d30);
  const ordinary = newId(0x6d40);
  for (const id of [yes, no, viewer, ordinary]) {
    await pool.query(
      "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(id), id],
    );
  }
  await grant(yes);
  await grant(viewer);

  const ledger = createEconomyLedger(database, bookId);
  const issuanceSource = 'fixture-reward';
  ok(
    await ledger.provisionAssetProgram({
      id: assetId,
      scale: 0,
      transferable: true,
      programId: 'earned-credit',
      issuanceSource,
      version: '1',
      supplyCap: '200',
      redeemable: true,
      expiresAt: null,
    }),
  );
  for (const accountId of [yes, no]) {
    ok(await ledger.enrollAssetProgramRecipient({ accountId, assetId, issuanceSource }));
    ok(
      await ledger.issueProgramUnits({
        accountId,
        assetId,
        issuanceSource,
        sourceReference: `first-post/${accountId}`,
        amount: '100',
      }),
    );
  }

  let now = new Date();
  const closesAt = new Date(now.getTime() + 60_000);
  const challengeSeconds = 120;
  const challengeEndsAt = new Date(closesAt.getTime() + challengeSeconds * 1000);
  function open(connection: EconomyDatabase = database) {
    return createPredictionStore(connection, {
      mode: 'test',
      bookId,
      assetId,
      sourceId,
      admit: (tx, parties) => lockNativeEconomyAdmission(tx, { node: 'b', ...parties }),
      clock: async () => now,
    });
  }
  const prediction = open();
  const terms = {
    marketId,
    question: 'Will the fixture entrant finish the race?',
    resolutionRule: 'Use the official fixture result published by the challenge deadline.',
    sourceUrl: 'https://fixture.example.test/races/fixture-race',
    closeZone: 'Asia/Shanghai',
    closesAt: closesAt.toISOString(),
    collateralCap,
    challengeSeconds,
  };
  ok(await prediction.provision(terms));
  const backing = { marketId, matchId, yes: { accountId: yes, stake: '17' }, no: { accountId: no, stake: '23' } };
  return {
    bookId,
    yes,
    no,
    viewer,
    ordinary,
    ledger,
    open,
    prediction,
    terms,
    backing,
    grant,
    revoke,
    close() {
      now = closesAt;
    },
    endChallenge() {
      now = challengeEndsAt;
    },
    balance: async (accountId: string) => ok(await ledger.readBalance({ accountId, assetId })),
    read: async (accountId: string) => ok(await prediction.readFor({ marketId, accountId })),
  };
}
