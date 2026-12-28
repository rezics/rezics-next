import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { shopChunkBytes } from '../../src/commerce/asset-shop-contract.ts';
import { createGiveaways } from '../../src/commerce/giveaways/service.ts';
import { loadGiveawayStock } from '../../src/commerce/giveaways/stock.ts';
import { readGiveawayConfig } from '../../src/composition/giveaways.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { assetSaleFixture } from '../economy/fixtures/asset-sale-native.ts';

if (!process.env.DATABASE_URL) throw new Error('Use a migrated Kernel test database.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const root = join(import.meta.dir, '../../../../.temp');

test('a giveaway directory cannot activate production or use a live book', () => {
  const env = { KERNEL_TEST_BOOK_GIVEAWAYS: root, KERNEL_ECONOMY_BOOK_ID: 'live', KERNEL_ECONOMY_NODE: 'b' };
  expect(readGiveawayConfig({ ...env, NODE_ENV: 'production' })).toBeUndefined();
  expect(() => readGiveawayConfig({ ...env, NODE_ENV: 'development' })).toThrow('KERNEL_ECONOMY_BOOK_ID');
});

async function fixture(directory: string) {
  const { buyerId, creatorA: hostId, creatorB: otherId, config, grant, revoke } = await assetSaleFixture(pool);
  const withdrawnId = newId(0x6d40);
  await pool.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
    [routeOf(withdrawnId), withdrawnId],
  );
  await grant(withdrawnId);
  for (const [actor, action] of [
    [hostId, 'gate:selling'],
    [otherId, 'gate:selling'],
    [otherId, 'gate:purchases'],
    [buyerId, 'gate:purchases'],
    [withdrawnId, 'gate:purchases'],
  ]) {
    await pool.query(
      `INSERT INTO access.resource_grant (route,resource_id,subject_id,subject_kind,action,valid,transaction_id)
       VALUES (0,$1,$2,'identity',$3,'(,)',$4)`,
      [GLOBAL_CONTEXT.id, actor, action, crypto.randomUUID()],
    );
  }
  const subjectId = newId(0x6d50);
  const bytes = Buffer.from('The Quay\n'.repeat(30000));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const approval = {
    id: 'quay',
    hostId,
    subjectId,
    host: 'Quay Press',
    edition: 'Reading copy',
    terms: ['Personal use'],
    limit: 1,
    file: { name: 'quay.txt', sha256, size: bytes.length },
  };
  await writeFile(join(directory, sha256), bytes);
  await writeFile(join(directory, 'giveaways.json'), JSON.stringify([approval]));
  const service = createGiveaways(pool, config, loadGiveawayStock(directory));
  const request = (accountId: string) => ({
    accountId,
    deadline: Date.now() + 5000,
    books: async (ids: readonly string[]) =>
      new Map(ids.filter((id) => id === subjectId).map((id) => [id, 'The Quay'])),
  });
  return { service, request, hostId, buyerId, otherId, withdrawnId, bookId: config.bookId, bytes, sha256, revoke };
}

test('one draw excludes withdrawals and only its claimant can receive the approved copy', async () => {
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'book-giveaway-'));
  try {
    const { service, request, hostId, buyerId, otherId, withdrawnId, bookId, bytes, sha256, revoke } =
      await fixture(directory);
    const host = () => request(hostId);
    const listing = async (actor: string) => (await service.page(request(actor), actor === hostId)).items[0]!;
    const { id, review: stockReview } = await listing(hostId);
    const publish = {
      kind: 'publish',
      id,
      review: stockReview,
      startsAt: new Date(Date.now() + 3600000).toISOString(),
      endsAt: new Date(Date.now() + 86400000).toISOString(),
      copies: 1,
      terms: 'Personal use',
      confirm: true,
    } as const;
    expect((await service.page(request(otherId), true)).items).toEqual([]);
    await expect(service.commit(request(otherId), 'wrong-host', publish)).rejects.toMatchObject({
      code: expect.stringMatching(/^(forbidden|not_found)$/),
    });
    await expect(service.commit(host(), 'excess', { ...publish, copies: 2 })).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(service.commit(host(), 'rights', { ...publish, terms: 'Commercial use' })).rejects.toMatchObject({
      code: 'conflict',
    });
    const hidden = { ...host(), books: async () => new Map<string, string>() };
    expect((await service.page(hidden, true)).items).toEqual([]);
    await expect(service.commit(hidden, 'hidden', publish)).rejects.toMatchObject({ code: 'not_found' });
    await service.commit(host(), 'publish', publish);
    await expect(service.commit(host(), 'second-publication', publish)).rejects.toMatchObject({ code: 'conflict' });
    const scheduled = await listing(hostId);
    expect(scheduled.publication?.state).toBe('scheduled');
    const { review } = scheduled;
    const action = { id, review, confirm: true } as const;
    const enter = { ...action, kind: 'enter' } as const;
    await expect(service.commit(request(buyerId), 'early', enter)).rejects.toMatchObject({ code: 'conflict' });

    // Move the window around the database clock without waiting for a scheduler or changing the accepted terms.
    await pool.query(
      `UPDATE commerce.test_book_giveaway SET starts_at=clock_timestamp()-interval '1 hour'
       WHERE book_id=$1 AND giveaway_id=$2`,
      [bookId, id],
    );
    await expect(service.commit(request(buyerId), 'stale', { ...enter, review: stockReview })).rejects.toMatchObject({
      code: 'conflict',
    });
    // Withdraw the middle entrant. Both surviving tickets must stay attached to their original readers.
    for (const actor of [buyerId, withdrawnId, otherId]) await service.commit(request(actor), 'enter', enter);
    await expect(service.commit(request(buyerId), 'duplicate', enter)).rejects.toMatchObject({ code: 'conflict' });
    await expect(service.commit(host(), 'self', enter)).rejects.toMatchObject({ code: 'not_found' });
    const ticketOf = async (actor: string) => (await listing(actor)).publication!.ticket!;
    const first = await ticketOf(buyerId);
    const second = await ticketOf(otherId);
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
    const withdraw = { ...action, kind: 'withdraw', ticket: await ticketOf(withdrawnId) } as const;
    await expect(service.commit(request(withdrawnId), 'enter', withdraw)).rejects.toMatchObject({
      code: 'idempotency_conflict',
    });
    await service.commit({ ...request(withdrawnId), books: hidden.books }, 'withdraw', withdraw);
    await service.commit(request(withdrawnId), 'enter', enter);
    expect((await listing(hostId)).publication).toMatchObject({ entries: 2, ticket: null });
    expect(await ticketOf(otherId)).toBe(second);
    await pool.query(
      `UPDATE access.resource_grant SET valid=tstzrange(lower(valid),clock_timestamp(),'[)')
       WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:purchases' AND upper_inf(valid)`,
      [GLOBAL_CONTEXT.id, withdrawnId],
    );
    await expect(service.commit(request(withdrawnId), 'enter', enter)).rejects.toMatchObject({
      code: 'platform_closed',
    });
    const draw = { ...action, kind: 'draw' } as const;
    await expect(service.commit(host(), 'early-draw', draw)).rejects.toMatchObject({ code: 'conflict' });
    await pool.query(
      `UPDATE commerce.test_book_giveaway SET ends_at=clock_timestamp()-interval '1 second'
       WHERE book_id=$1 AND giveaway_id=$2`,
      [bookId, id],
    );
    const attempts = await Promise.allSettled(['draw-a', 'draw-b'].map((key) => service.commit(host(), key, draw)));
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find((attempt) => attempt.status === 'rejected')).toMatchObject({ reason: { code: 'conflict' } });
    const result = (await listing(hostId)).publication!;
    expect(result).toMatchObject({ state: 'drawn', entries: 2, claimed: 0 });
    expect(result.winners).toHaveLength(1);
    const winner = result.winners[0]!;
    expect([first, second]).toContain(winner);
    const reader = winner === first ? buyerId : otherId;
    const loser = winner === first ? otherId : buyerId;
    const claim = { ...action, kind: 'claim', ticket: winner } as const;
    const file = { id, review, offset: 0 };
    await expect(service.download(request(reader), file)).rejects.toMatchObject({ code: 'not_found' });
    for (const ticket of [winner, winner === first ? second : first]) {
      await expect(service.commit(request(loser), ticket, { ...claim, ticket })).rejects.toMatchObject({
        code: expect.stringMatching(/^(conflict|not_found|forbidden)$/),
      });
    }
    const receipt = await service.commit(request(reader), 'claim', claim);
    expect(await service.commit(request(reader), 'claim', claim)).toEqual(receipt);
    expect((await listing(reader)).publication?.claimedAt).toBeTruthy();
    expect((await listing(hostId)).publication).toMatchObject({ winners: [winner], claimed: 1, claimedAt: null });
    await expect(service.download(request(loser), file)).rejects.toMatchObject({ code: 'not_found' });
    const chunk = await service.download(request(reader), file);
    expect(chunk).toMatchObject({
      sha256,
      size: bytes.length,
      data: bytes.subarray(0, shopChunkBytes).toString('base64'),
    });
    const next = { ...file, offset: shopChunkBytes };
    expect((await service.download(request(reader), next)).data).toBe(
      bytes.subarray(shopChunkBytes).toString('base64'),
    );
    await writeFile(join(directory, sha256), Buffer.alloc(bytes.length));
    await expect(service.download(request(reader), next)).rejects.toMatchObject({ code: 'dependency_unavailable' });
    await revoke(reader);
    await expect(service.download(request(reader), next)).rejects.toMatchObject({ code: 'platform_closed' });
    await expect(service.commit(request(reader), 'claim', claim)).rejects.toMatchObject({ code: 'platform_closed' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
