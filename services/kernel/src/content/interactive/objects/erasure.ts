import type { CommandTransaction } from '../../../command/command.ts';
import { query } from '../../video/database.ts';
import { route } from '../../video/model.ts';
import target from './erasure-target.sql';
import clearRoles from './clear-roles.sql';
import lockRetirement from './lock-retirement.sql';
import lockReview from './lock-review.sql';
import deleteDecisions from './delete-decisions.sql';
import deleteReview from './delete-review.sql';
import deletePackage from './delete-package.sql';

export type InteractiveErasureTarget = { kind: 'owner' | 'review'; id: string };
export async function interactiveErasureTarget(db: CommandTransaction, account: string) {
  return (await query<InteractiveErasureTarget>(db)(target, { account })).rows[0];
}

/** Terminal erasure and expiry use the same bounded disposal. A package lock
 * serializes review and Post claims. Do not cascade an arbitrary review history. */
export async function disposeInteractivePackage(db: CommandTransaction, owner: string, id: string, expired: boolean) {
  const key = { route: route(id), id };
  if (!(await query(db)(lockRetirement, { ...key, owner, expired })).rowCount) return false;
  const review = (await query<{ approval_id: string }>(db)(lockReview, key)).rows[0];
  if (review) {
    const approval = review.approval_id;
    if ((await query(db)(deleteDecisions, { route: key.route, approval })).rowCount === 48) return true;
    if ((await query(db)(deleteReview, { ...key, approval })).rowCount !== 1)
      throw new Error('Interactive review changed during disposal');
  }
  const removed = await query(db)(deletePackage, { ...key, owner });
  return !!review || removed.rowCount === 1;
}

export async function eraseInteractivePage(
  db: CommandTransaction,
  account: string,
  { kind, id }: InteractiveErasureTarget,
) {
  if (kind === 'owner') return disposeInteractivePackage(db, account, id, false);
  const result = await query<{ changed: boolean }>(db)(clearRoles, { route: route(id), id, account });
  return result.rows[0]?.changed === true;
}
