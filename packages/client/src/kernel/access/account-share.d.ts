import { type CommandTransaction } from '../command/command.ts';
import { type OperationalTransaction } from '../command/operational.ts';
import type { AccessContext, AccountActor } from '../request/access.ts';
/** Hold the account against deletion until the owning command commits or rolls back.
 * Call before creating per-account state; this does not replace command authorization.
 */
export declare function shareAccount(tx: CommandTransaction, accountId: string): Promise<'active'>;
/** A writer on the acting account's home can fence its exact admission snapshot
 * through receipt lookup. A copied actor or another attempt has no observation. */
export declare function shareAdmittedAccount(tx: CommandTransaction, actor: AccountActor, context: AccessContext): Promise<boolean>;
/** The same terminal fence, without lending operational work command authority. */
export declare function fenceOperationalAccount(tx: OperationalTransaction, accountId: string): Promise<'active'>;
