import { expect, test } from 'bun:test';
import { DRIVE_PAGE_SIZE, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('reprice pages opaque snapshot IDs once, rejects changed evidence and undoes only the selected batch', async () => {
  const native = await postPublicationFixture();
  try {
    const { system, author } = native;
    const db = system.database.admin;
    const accountId = system.actors.other.actor.accountId;
    const category = 'save';
    const scope = { category, accountId, batchId: crypto.randomUUID(), mode: 'apply' } as const;
    const undo = { ...scope, mode: 'undo' } as const;
    async function call<K extends keyof DriveRequest>(op: K, body: DriveRequest[K], status = 200, key?: string) {
      const result = await native.call('POST', '/v1/drive/' + op, body, key ? { key } : {});
      expect(result.status, op + ' ' + (result.status === status ? '' : JSON.stringify(result.value))).toBe(status);
      return result.value as DriveResponse[K];
    }
    async function seed(count: number, pending = false) {
      // Exercise the native snapshot projection. Its opaque storage IDs do not encode a route.
      const result = await db.query<{ storage_id: string }>(
        `WITH snapshots AS (
          INSERT INTO access.private_file_identity(route,account_id,snapshot_id,generation)
          SELECT $1,$2,gen_random_uuid(),n FROM generate_series(1,$3) n RETURNING *
        )
        INSERT INTO access.private_file(route,account_id,snapshot_id,generation,profile_id,kind,size_bytes,sha256,created_at,saved_at,source_device,state,next_chunk)
        SELECT route,account_id,snapshot_id,generation,'test','vn-save',10,repeat('0',64),now(),now(),repeat('a',12),
               CASE WHEN $4 THEN 'uploading' ELSE 'complete' END,CASE WHEN $4 THEN 0 ELSE 1 END
        FROM snapshots RETURNING storage_id`,
        [routeOf(accountId), accountId, count, pending],
      );
      return result.rows[0]!.storage_id;
    }
    async function setPercent(percent: number) {
      const selector = { category, accountId, resourceId: null } as const;
      const rule = await call('chargeRule', selector);
      await call('chargePolicy', {
        ...selector,
        expectedRevision: rule.revision,
        expectedEffectiveRevision: rule.effectiveRevision,
        expectedInheritedRevision: rule.inheritedRevision,
        settings: {
          currentPercent: percent,
          historyPercent: percent,
          allowanceBytes: 0,
          releaseTarget: 'owner',
          historyTarget: 'owner',
        },
      });
    }
    function write(item: DriveResponse['chargeReview']['items'][number]) {
      return { category: item.category, accountId, resourceId: item.resourceId, basis: item.basis, quote: item.quote! };
    }
    await call('chargeReview', scope, 403);
    await grantAccountActions(
      system.kernel,
      nativeOperator(system),
      { id: GLOBAL_CONTEXT, route: 0 },
      author.actor.accountId,
      ['drive:admin', 'gate:drive_admin'],
    );
    await seed(DRIVE_PAGE_SIZE + 1);
    const pending = await seed(1, true);
    await setPercent(40);
    const page = await call('chargeReview', scope);
    expect(page.items).toHaveLength(DRIVE_PAGE_SIZE);
    const added = await seed(1);
    await call('chargeReview', { ...undo, cursor: page.next! }, 400);
    const end = await call('chargeReview', { ...scope, cursor: page.next! });
    expect(end.next).toBeNull();
    expect(end.items).toHaveLength(2);
    expect(end.items[1]).toMatchObject({ resourceId: pending, quote: null, status: 'pending' });
    expect((await call('chargeReview', { ...scope, resourceId: added })).items[0]).toMatchObject({
      status: 'unchanged',
      current: { chargedBytes: '4' },
    });
    const first = page.items[0]!;
    const other = page.items[1]!;
    expect(first).toMatchObject({ current: { chargedBytes: '10' }, proposed: { chargedBytes: '4' } });
    const exact = { ...scope, resourceId: first.resourceId };
    expect((await call('chargeReview', exact)).items[0]!.basis).toBe(first.basis);
    await call('reprice', { ...write(first), resourceId: other.resourceId }, 412);
    await call('reprice', { ...write(first), basis: other.basis }, 412);
    // A return to the same measured bytes cannot revive a quote from before a withdrawal.
    for (const trashed of [true, false])
      await db.query('UPDATE access.private_file SET trashed=$3 WHERE account_id=$1 AND storage_id=$2', [
        accountId,
        other.resourceId,
        trashed,
      ]);
    await call('reprice', write(other), 412);
    const key = crypto.randomUUID();
    await call('reprice', write(first), 200, key);
    expect((await call('chargeReview', exact)).items[0]!.status).toBe('already_applied');
    const batch = await call('chargeReview', undo);
    expect(batch.items).toHaveLength(1);
    const original = batch.items[0]!;
    expect(original).toMatchObject({ resourceId: first.resourceId, proposed: first.current });
    await setPercent(75);
    await call('reprice', write(original), 412);
    const quota = await call('quotaRule', { accountId, category });
    await call('policy', {
      accountId,
      category,
      expectedRevision: quota.revision,
      expectedDefaultRevision: quota.defaultRevision,
      settings: { mode: 'enforce', limitBytes: 1, limitFiles: null },
    });
    const rollback = (await call('chargeReview', { ...undo, resourceId: first.resourceId })).items[0]!;
    await call('reprice', write(rollback));
    await call('reprice', write(first), 200, key);
    expect((await call('chargeReview', undo)).items).toHaveLength(0);
    expect((await call('chargeReview', exact)).items[0]!.current).toEqual(first.current);
    const usage = await call('usage', { scope: { ownerKind: 'account', ownerId: accountId } });
    const used = (DRIVE_PAGE_SIZE + 2) * 10;
    expect(usage.items.find((item) => item.category === category)).toMatchObject({
      usedBytes: used,
      chargedBytes: used - 6,
      reservedBytes: 10,
    });
    // Withdrawing a discounted save reinstates the full private recovery reservation.
    // The lowered ceiling must block new growth without trapping the active snapshot.
    await db.query('UPDATE access.private_file SET trashed=true WHERE account_id=$1 AND storage_id=$2', [
      accountId,
      added,
    ]);
    const after = await call('usage', { scope: { ownerKind: 'account', ownerId: accountId } });
    expect(after.items.find((item) => item.category === category)).toMatchObject({
      usedBytes: used - 10,
      chargedBytes: used - 10,
      reservedBytes: 20,
    });
    const selected = { category, accountId, resourceId: first.resourceId } as const;
    const rule = await call('chargeRule', selected);
    const override = {
      ...selected,
      expectedRevision: rule.revision,
      expectedEffectiveRevision: rule.effectiveRevision,
      expectedInheritedRevision: rule.inheritedRevision,
      settings: { ...rule.effective, allowanceBytes: 1 },
    };
    await call('chargePolicy', { ...override, settings: { ...override.settings, releaseTarget: 'distribution' } }, 400);
    await call('chargePolicy', override);
    const pinned = await call('chargeRule', selected);
    const reset = {
      ...selected,
      expectedRevision: pinned.revision,
      expectedEffectiveRevision: pinned.effectiveRevision,
      expectedInheritedRevision: pinned.inheritedRevision,
      settings: null,
    };
    await setPercent(30);
    await call('chargePolicy', reset, 409);
    const newRule = await call('chargeRule', selected);
    expect(newRule.effectiveRevision).toBe(pinned.effectiveRevision);
    expect((await call('chargeReview', exact)).items[0]!.proposed.chargedBytes).toBe('7');
    await call('chargePolicy', { ...reset, expectedInheritedRevision: newRule.inheritedRevision });
    expect((await call('chargeReview', exact)).items[0]!.proposed.chargedBytes).toBe('3');
  } finally {
    await native.close();
  }
});
