import type { Pool } from 'pg';
import {
  runCommand,
  withSingleCommandAttempt,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { routeOf } from '../route/contract.ts';
import { within } from './deadline.ts';
import { withManagementReadConnection } from './management-read-connection.ts';
import {
  parseMainLifecyclePage,
  parseMainLifecycleRequest,
  type MainErasure,
  type MainLifecyclePage,
  type MainLifecycleReader,
} from './main-lifecycle-contract.ts';
import { CommandUnavailableError } from './unavailable.ts';
import { recordMainLifecycleHistory } from './main-lifecycle-history.ts';
import disclosure from '../command/main-disclosure.sql';
import checkpoint from './main-lifecycle-checkpoint.sql';
import empty from './main-lifecycle-empty.sql';
import advance from './main-lifecycle-advance.sql';
import project from './main-lifecycle-project.sql';
import received from './main-lifecycle-received.sql';
import tombstone from './main-lifecycle-tombstone.sql';
import erasure from './lifecycle-erasure.sql';
import queueAuth from './main-auth-closure-enqueue.sql';

async function installed(client: CommandTransaction, row: MainLifecyclePage['rows'][number]) {
  const original = row.erasure;
  if (!original) return false;
  const expired = original === 'registration-expired';
  const result = await nativeSourceQuery(client, received, {
    route: routeOf(row.accountId)!,
    account_id: row.accountId,
    kind: row.kind,
    expired,
    transaction_id: row.transactionId,
    version: expired ? 0 : original.version,
    at: expired ? null : original.at,
    receipt_id: expired ? null : original.receiptId,
    floor: BigInt(expired ? row.minimumAuthnEpoch : original.minimumAuthnEpoch),
  });
  return !!result;
}

async function installErasure(tx: CommandTransaction, original: MainErasure): Promise<CommandEvent> {
  const { route, accountId, version, at, receiptId, minimumAuthnEpoch, priorOperatorAccountId, transactionId } =
    original;
  if (!transactionId) throw new Error('The original Platform fence receipt is unavailable');
  await tombstone.run(tx, {
    route,
    account_id: accountId,
    receipt_id: receiptId,
    transaction_id: transactionId,
    floor: BigInt(minimumAuthnEpoch),
    prior_operator_id: priorOperatorAccountId,
  });
  await erasure.run(tx, { route, account_id: accountId, version, at });
  return {
    type: 'com.rezics.access.account-tombstoned.v1',
    subject: accountId,
    data: { receiptId, accountId, minimumAuthnEpoch, kind: 'tombstone', priorOperatorAccountId },
  };
}

/** Exactly one bounded source page, no connection held across the request.
 * A change of source epoch needs a new walk, never a cursor from the old home.
 * Both epoch and revision participate in the receiving compare-and-set.
 */
export async function receiveMainLifecycle(pool: Pool, partition: number, read: MainLifecycleReader, deadline: number) {
  if (!parseMainLifecycleRequest({ partition, after: '0' })) throw new RangeError('Invalid lifecycle home');
  const before = await withManagementReadConnection(pool, deadline, (client) =>
    nativeSourceQuery(client, checkpoint, { partition_no: partition }),
  );
  if (!before) throw new CommandUnavailableError('overloaded', partition);
  if (before.writeState !== 'active')
    throw new CommandUnavailableError(before.writeState === 'moved' ? 'moved' : 'fenced', partition);

  async function load(after: string) {
    const value = await within(deadline, () => read({ partition, after }, deadline));
    const page = parseMainLifecyclePage(value);
    if (!page || page.partition !== partition || page.after !== after)
      throw new CommandUnavailableError('overloaded', partition);
    return page;
  }

  let page = await load(before.revision);
  if (page.epoch < before.sourceEpoch) throw new CommandUnavailableError('fenced', partition);
  if (before.sourceEpoch && page.epoch !== before.sourceEpoch) {
    const fresh = await load('0');
    if (fresh.epoch !== page.epoch || !fresh.rows.length) throw new CommandUnavailableError('fenced', partition);
    page = fresh;
  }
  const last = page.rows.at(-1);
  if (!last) return { after: before.revision, more: false };
  const next = { after: last.revision, more: page.more };
  // A terminal row always arrives alone. Do not recreate a retired receipt
  // after a repeated notification or on an epoch restart.
  const known =
    last.erasure && (await withManagementReadConnection(pool, deadline, (client) => installed(client, last)));
  const historical =
    !known && last.erasure && last.erasure !== 'registration-expired' && last.erasure.retiredBeforeEnrollment;
  const save = async (client: CommandTransaction) => {
    const params = nativeQueryValues(advance, {
      partition_no: partition,
      home_epoch: before.homeEpoch,
      before_epoch: before.sourceEpoch,
      before_revision: BigInt(before.revision),
      source_epoch: page.epoch,
      revision: BigInt(last.revision),
    });
    const result = await client.query(advance.sql, params);
    if (result.rowCount !== 1) throw new CommandUnavailableError('contention', partition);
  };

  if (known || historical) {
    // Only the operational cursor changes. No profile, receipt, event or
    // identity-bearing marker is written for a pre-enrollment retirement.
    await withBoundedCommandConnection(pool, deadline, async (client) => {
      if (!historical) return save(client);
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      // Take the lock in a separate statement so READ COMMITTED sees every
      // completed actor write. In-doubt preparations hold it until settlement.
      const input = { account_id: last.accountId };
      const actor = await nativeSourceQuery(client, disclosure, input);
      if (!actor?.clear) throw new CommandUnavailableError('contention', partition);
      const footprint = await nativeSourceQuery(client, empty, { ...input, route: routeOf(last.accountId)! });
      if (!footprint?.unused) throw new CommandUnavailableError('fenced', partition);
      await save(client);
      if ((await client.query('COMMIT')).command !== 'COMMIT')
        throw new CommandUnavailableError('overloaded', partition);
    });
    return next;
  }

  await withSingleCommandAttempt(() =>
    runCommand(pool, { maintenance: true, partition, deadline }, async (tx) => {
      if (last.erasure) await tx.query('SET LOCAL synchronous_commit = on');
      await save(tx);
      const records = page.rows.map((row, slot) => ({ ...row, slot, route: routeOf(row.accountId) }));
      const params = nativeQueryValues(project, {
        partition_no: partition,
        records: jsonArrayParameter(records),
        operator_at: last.erasure && last.erasure !== 'registration-expired' ? last.erasure.at : null,
      });
      const result = await tx.query(project.sql, params);
      if (result.rowCount !== page.rows.length) throw new CommandUnavailableError('fenced', partition);

      const events: CommandEvent[] = [];
      for (const row of page.rows) {
        const { accountId, kind, erasure: original } = row;
        if (original && original !== 'registration-expired') {
          events.push(await installErasure(tx, original));
          // The native producer records a null obligation if the originating
          // fence is ambiguous. Never acknowledge such a checkpoint.
          await tx.query('SET CONSTRAINTS access.auth_erasure_producer IMMEDIATE');
          if (!(await installed(tx, row))) throw new CommandUnavailableError('fenced', partition);
          await queueAuth.run(tx, { route: original.route, account_id: accountId });
          if (kind !== 'organization') continue;
        }
        events.push({ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } });
      }
      await recordMainLifecycleHistory(tx, page, events);
      return { value: next, events };
    }),
  );
  return next;
}
