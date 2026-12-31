import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { erasureEvent } from './account-erasure-event.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import authority from './account-erasure-uploads-authority.sql';
import account from './account-erasure-report-staff-account.sql';
import lock from './account-erasure-report-staff-lock.sql';
import removeAssignment from './account-erasure-report-staff-assignment.sql';
import dropResolver from './account-erasure-report-staff-resolution.sql';
import clear from './account-erasure-report-staff-clear.sql';
import retire from './account-erasure-report-staff-invite.sql';
import page from './account-erasure-report-staff-page.sql';

type Role = { route: number; report_id: string; revision: number; peer: string | null };

function route(id: string) {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid report staff key');
  return value;
}

/** Missing evidence must not silently detach a real reviewer. */
export async function reportStaffDeleted(tx: CommandTransaction, id: string) {
  const result = await tx.query<{ deleted: boolean }>(
    account.sql, nativeQueryValues(account, { route: route(id), account_id: id }),
  );
  if (result.rowCount !== 1) throw new Error('Missing report staff account');
  return result.rows[0]!.deleted;
}

/** The caller shares its 50-key budget with reporter erasure. Keep no
 * connection while handing an invitation to the other account's partition. */
export async function eraseReportStaffPage(pool: Pool, accountId: string, size: number): Promise<number> {
  if (!Number.isInteger(size) || size < 1 || size > 50) throw new TypeError('Invalid report staff page');
  const home = { route: route(accountId), account_id: accountId };
  const barrier = async (tx: CommandTransaction) => {
    const result = await tx.query<{ at: string }>(authority.sql, nativeQueryValues(authority, home));
    if (result.rowCount !== 1) throw new Error('Missing report staff erasure authority');
    return result.rows[0]!.at;
  };
  const command = (owner: number) => ({ maintenance: true as const, partition: partitionOf(owner) });
  const { value: { at, roles } } = await runCommand(pool, command(home.route), async (tx) => {
    const at = await barrier(tx);
    const { rows: roles } = await tx.query<Role>(page.sql, nativeQueryValues(page, { ...home, size }));
    const value = { at, roles };
    if (!roles.length) return noEffect(value);
    await markAccountErasureFound(tx, accountId, 'content');
    return { value, events: [erasureEvent()] };
  });
  for (const role of roles) {
    if (role.route !== (role.revision === -1 ? home.route : route(role.report_id)))
      throw new Error('Invalid report staff route');
    const source = { ...role, account_id: accountId };
    const peer = role.peer;
    if (peer) {
      const peerRoute = route(peer);
      await runCommand(pool, command(peerRoute), async (tx) => {
        if ((await barrier(tx)) !== at) throw new Error('Report staff barrier changed');
        if (await reportStaffDeleted(tx, peer)) return noEffect(null);
        const result = await tx.query(retire.sql, nativeQueryValues(retire, { ...source, peer, peer_route: peerRoute }));
        return result.rowCount ? { value: null, events: [erasureEvent()] } : noEffect(null);
      });
    }
    await runCommand(pool, command(role.route), async (tx) => {
      if ((await barrier(tx)) !== at) throw new Error('Report staff barrier changed');
      if (role.revision > 0) {
        if (!(await lock.run(tx, { route: role.route, report_id: role.report_id })))
          throw new Error('Missing report triage source');
      }
      const key = { route: role.route, report_id: role.report_id, account_id: accountId };
      const result = role.revision < 0
        ? await tx.query(removeAssignment.sql, nativeQueryValues(removeAssignment, key))
        : role.revision === 0
          ? await tx.query(dropResolver.sql, nativeQueryValues(dropResolver, key))
          : await tx.query(clear.sql, nativeQueryValues(clear, source));
      return result.rowCount ? { value: null, events: [erasureEvent()] } : noEffect(null);
    });
  }
  return roles.length;
}
