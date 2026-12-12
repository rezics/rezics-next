import { commandTime, hasLiveCommandTransaction, type CommandTransaction } from '../command/command.ts';
import { hasLiveOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LifecycleDeniedError } from './lifecycle-20261025094010-command.ts';
import type { AccessContext, AccountActor } from '../request/access.ts';
import { accessCommandAttempt, admittedCommandAccount } from './command-admission.ts';
import share from './account-share.sql';
import shareAdmitted from './account-share-admitted.sql';

/** Hold the account against deletion until the owning command commits or rolls back.
 * Call before creating per-account state; this does not replace command authorization.
 */
export async function shareAccount(tx: CommandTransaction, accountId: string): Promise<'active'> {
  if (!hasLiveCommandTransaction(tx)) throw new LifecycleDeniedError();
  return holdAccount(tx, accountId);
}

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

/** The same terminal fence, without lending operational work command authority. */
export async function fenceOperationalAccount(tx: OperationalTransaction, accountId: string): Promise<'active'> {
  if (!hasLiveOperationalTransaction(tx)) throw new LifecycleDeniedError();
  return holdAccount(tx, accountId);
}

async function holdAccount(tx: CommandTransaction, accountId: string): Promise<'active'> {
  const route = routeOf(accountId);
  if (route === null) throw new LifecycleDeniedError();
  // The owner reserves one lock statement. Keep the compiled wire and original
  // bind types when a cold Reylo runner would first probe the database schema.
  const [account] = (
    await tx.query<{ state: string; fenced: boolean }>(share['~standard'].query.text, [route, accountId])
  ).rows;
  if (!account || account.state !== 'active' || account.fenced) throw new LifecycleDeniedError();
  return 'active';
}
