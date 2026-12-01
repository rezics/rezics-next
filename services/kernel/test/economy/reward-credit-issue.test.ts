import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { lockNativeEconomyAdmission } from '../../src/access/gates/economy-admission.ts';
import { createEconomyLedger } from '../../src/economy/ledger.ts';
import { createRewardCreditIssuePort } from '../../src/economy/reward-programme/issue.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';
import { openIsolatedEconomyDatabase } from './fixtures/isolated-database.ts';

test('the contribution issues and redeems once, and its committed receipt survives admission revocation', async () => {
  const db = await openIsolatedEconomyDatabase();
  const pool = new Pool({ connectionString: db.url });
  try {
    const database = bookFixtureDatabase(pool);
    const bookId = 'test:earned-credit';
    const ledger = createEconomyLedger(database, bookId);
    let trialOpen = false;
    let trialChecks = 0;
    const config = {
      mode: 'test',
      bookId,
      assetId: 'contribution-credit-v1',
      programId: 'contribution-credit',
      issuanceSource: 'incentive-actions',
      amount: '10',
      admit: (tx: Parameters<typeof lockNativeEconomyAdmission>[0], accountId: string) =>
        lockNativeEconomyAdmission(tx, { accountId, node: 'b' }),
      async authorizeTrial() {
        trialChecks++;
        return trialOpen ? 'allowed' : 'denied';
      },
    } satisfies Parameters<typeof createRewardCreditIssuePort>[1];
    const owner = createRewardCreditIssuePort(database, config);
    const accountId = newId(0x6271);
    const otherAccountId = newId(0x6272);
    const action = { accountId, actionId: crypto.randomUUID(), sourceEventId: 'opening-publication-1' };
    expect(
      await ledger.provisionAssetProgram({
        id: config.assetId,
        programId: config.programId,
        version: '1',
        scale: 0,
        transferable: true,
        issuanceSource: config.issuanceSource,
        supplyCap: '50',
        redeemable: true,
        expiresAt: null,
      }),
    ).toMatchObject({ kind: 'ok' });
    for (const id of [accountId, otherAccountId]) {
      await pool.query(
        "INSERT INTO access.account(route, account_id, kind, state, transaction_id) VALUES ($1,$2,'actor','active',$2)",
        [routeOf(id), id],
      );
    }
    const awardee = { accountId, assetId: config.assetId };
    expect(
      await ledger.enrollAssetProgramRecipient({ ...awardee, issuanceSource: config.issuanceSource }),
    ).toMatchObject({
      kind: 'ok',
    });
    expect(await owner.reconcile(action)).toEqual({ kind: 'ok', value: null });
    expect(await owner.issue(action)).toEqual({ kind: 'not_admitted' });
    await pool.query(
      `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
       SELECT 0, $1, subject_id, 'identity', 'gate:economy', '(,)', subject_id
       FROM unnest($2::uuid[]) AS grantee(subject_id)`,
      [GLOBAL_CONTEXT.id, [accountId, otherAccountId]],
    );
    expect(await owner.issue(action)).toEqual({ kind: 'not_admitted' });
    expect(await owner.reconcile(action)).toEqual({ kind: 'ok', value: null });
    trialOpen = true;
    const [accepted, duplicate] = await Promise.all([owner.issue(action), owner.issue(action)]);
    if (accepted.kind !== 'ok') throw new Error(`Expected issue receipt, received ${accepted.kind}`);
    expect(duplicate).toEqual(accepted);
    expect(accepted.value).toMatchObject({ assetId: config.assetId, amount: '10' });
    expect(await owner.issue({ ...action, sourceEventId: 'changed-source' })).toEqual({ kind: 'operation_conflict' });
    expect(await owner.issue({ ...action, actionId: crypto.randomUUID() })).toEqual({ kind: 'operation_conflict' });
    expect(await owner.reconcile({ ...action, accountId: otherAccountId })).toEqual({ kind: 'operation_conflict' });
    expect(await owner.readFor({ ...action, accountId: otherAccountId })).toEqual({ kind: 'ok', value: null });
    trialOpen = false;
    expect(await owner.readFor(action)).toEqual(accepted);
    expect(await owner.reconcile(action)).toEqual(accepted);
    expect(trialChecks).toBe(2);
    expect(await ledger.readStatement({ ...awardee, limit: 10 })).toMatchObject({
      kind: 'ok',
      value: { entries: [{ operationId: accepted.value.statementOperationId, kind: 'issue', postedDelta: '10' }] },
    });

    const redemption = { ...awardee, redemptionReference: 'private-benefit-1', amount: '3' };
    const redeemed = await ledger.redeemProgramUnits(redemption);
    expect(redeemed).toMatchObject({ kind: 'ok' });
    expect(await ledger.redeemProgramUnits(redemption)).toEqual(redeemed);
    expect(await ledger.readBalance(awardee)).toMatchObject({ kind: 'ok', value: { available: '7', held: '0' } });

    await pool.query(
      `DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'`,
      [GLOBAL_CONTEXT.id, accountId],
    );
    const recovered = createRewardCreditIssuePort(database, config);
    expect(await recovered.readFor(action)).toEqual({ kind: 'not_admitted' });
    expect(await recovered.reconcile(action)).toEqual(accepted);
    expect(await recovered.issue(action)).toEqual(accepted);
    const absent = { ...action, actionId: crypto.randomUUID(), sourceEventId: 'opening-publication-2' };
    expect(await recovered.reconcile(absent)).toEqual({ kind: 'ok', value: null });
    expect(await recovered.issue(absent)).toEqual({ kind: 'not_admitted' });
    expect(await ledger.readBalance(awardee)).toMatchObject({ kind: 'ok', value: { available: '7' } });
  } finally {
    await pool.end();
    await db.close();
  }
}, 45_000);
