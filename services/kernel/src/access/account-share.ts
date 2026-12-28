import { commandTime, hasLiveCommandTransaction, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { AccessContext, AccountActor } from '../request/access.ts';
import { accessCommandAttempt, admittedCommandAccount } from './command-admission.ts';
import shareAdmitted from './account-share-admitted.sql';

export { fenceOperationalAccount, shareAccount } from '../command/operational.ts';

/** A writer on the acting account's home can fence its exact admission snapshot
 * through receipt lookup. A copied actor or another attempt has no observation. */
export async function shareAdmittedAccount(
  tx: CommandTransaction,
  actor: AccountActor,
  context: AccessContext,
): Promise<boolean> {
  const route = routeOf(actor.accountId);
  const attempt = accessCommandAttempt(context);
  if (
    route === null ||
    !attempt ||
    partitionOf(route) !== attempt.partition ||
    !hasLiveCommandTransaction(tx) ||
    commandTime(tx) !== attempt.time
  )
    return false;
  const admitted = admittedCommandAccount(context, actor);
  if (!admitted) return false;
  const row = await shareAdmitted.run(tx, { route, account_id: actor.accountId });
  return row?.minimumAuthnEpoch === admitted.minimumAuthnEpoch && row.operatorAccountId === admitted.operatorAccountId;
}
