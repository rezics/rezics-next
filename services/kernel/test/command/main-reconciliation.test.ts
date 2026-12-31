import { expect, test } from 'bun:test';
import { mainReconciliation } from '../../src/command/main-reconciliation.ts';
import type { MainAuthority, MainTicket } from '../../src/command/main-protocol.ts';
import { preparedName } from '../../src/command/main-stage.ts';
import prepared from '../../src/command/main-in-doubt.sql';
import { nativeQueryValues } from '../../src/database/native-source-query.ts';
import { createPool } from '../../src/database/pool.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const deadline = () => Date.now() + 5000;
const ticket = (partition: number): MainTicket => ({
  partition,
  installation: crypto.randomUUID(),
  attemptId: Bun.randomUUIDv7(),
  binding: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
});
function unexpected(): never {
  throw new Error('Recovery must request the original decision only');
}

test('a failed early delivery retries despite a continuing stream in higher homes', async () => {
  const db = await openIsolatedDatabase();
  const main = createPool(db.url, { max: 1 });
  async function enqueue(partition: number) {
    const item = ticket(partition);
    await main.query(
      'INSERT INTO access.main_authority_delivery(partition_no, attempt_id, binding, installation) VALUES($1,$2,$3,$4)',
      [partition, item.attemptId, item.binding, item.installation],
    );
    return item;
  }
  try {
    const first = await enqueue(0);
    const second = await enqueue(1);
    const attempts: MainTicket[] = [];
    const worker = mainReconciliation(main, {
      current: unexpected,
      decide: unexpected,
      resolve: unexpected,
      async delivered(item) {
        attempts.push(item);
        if (attempts.length === 1) throw new Error('Lost acknowledgement');
      },
    });
    await expect(worker.acknowledge(deadline())).rejects.toThrow('Lost acknowledgement');
    for (let partition = 2; partition <= 4; partition++) {
      await enqueue(partition);
      await worker.acknowledge(deadline());
    }
    expect(attempts).toEqual([first, second, first]);
    expect((await main.query('SELECT partition_no FROM access.main_authority_delivery ORDER BY 1')).rows).toEqual([
      { partition_no: 2 },
      { partition_no: 3 },
      { partition_no: 4 },
    ]);
  } finally {
    await closeDatabaseResources(() => main.end(), db.close);
  }
}, 60_000);

test('isolated recovery ignores clock skew and two concurrent resolvers only acknowledge an installed result', async () => {
  const db = await openIsolatedDatabase();
  const main = createPool(db.url, { max: 2 });
  const item = ticket(7);
  const gid = preparedName(item);
  const attempts: MainTicket[] = [];
  const both = Promise.withResolvers<void>();
  let resolutions = 0;
  const authority: MainAuthority = {
    current: unexpected,
    decide: unexpected,
    async resolve(observed) {
      expect(observed).toEqual(item);
      if (++resolutions === 2) both.resolve();
      await both.promise;
      return 'commit';
    },
    async delivered(observed) {
      attempts.push(observed);
    },
  };
  try {
    const connection = await main.connect();
    try {
      await connection.query('BEGIN');
      await connection.query(
        'INSERT INTO access.main_authority_delivery(partition_no, attempt_id, binding, installation) VALUES($1,$2,$3,$4)',
        [item.partition, item.attemptId, item.binding, item.installation],
      );
      await connection.query("PREPARE TRANSACTION '" + gid + "'");
    } finally {
      connection.release(true);
    }
    // Shift just the source timestamps two seconds ahead of the restored host.
    // Exercise the actual declared predicate and bindings with a real PREPARE.
    const skew = prepared.sql.replace(
      'FROM pg_prepared_xacts',
      "FROM (SELECT gid, owner, database, statement_timestamp() + interval '2 seconds' AS prepared FROM pg_prepared_xacts) skew",
    );
    const visible = async (grace_ms: number) =>
      main.query(
        skew,
        nativeQueryValues(prepared, {
          after_gid: '',
          through_gid: '',
          grace_ms,
        }),
      );
    expect((await visible(5000)).rows).toHaveLength(0);
    expect((await visible(0)).rows).toMatchObject([{ gid, owned: true }]);
    const one = mainReconciliation(main, authority);
    const two = mainReconciliation(main, authority);
    expect(await one.acknowledge(deadline())).toBe(false);
    expect(await Promise.all([one.settle(deadline(), true), two.settle(deadline(), true)])).toEqual([true, true]);
    expect(attempts).toEqual([]);
    expect(await one.acknowledge(deadline())).toBe(true);
    expect(await two.acknowledge(deadline())).toBe(false);
    expect(attempts).toEqual([item]);
  } finally {
    // This fixture owns the single known decision even if an assertion interrupted settlement.
    if (
      (await main.query('SELECT FROM pg_prepared_xacts WHERE database=current_database() AND gid=$1', [gid])).rowCount
    )
      await main.query("COMMIT PREPARED '" + gid + "'");
    await closeDatabaseResources(() => main.end(), db.close);
  }
}, 60_000);
