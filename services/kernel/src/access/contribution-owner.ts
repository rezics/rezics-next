import {
  authoritativeTimeValue,
  currentCommand,
  currentCommandReceipt,
  type AuthoritativeTime,
  type CommandTransaction,
} from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import moveOwner from './contribution-owner.sql';
import lock from './manuscript-editor-lock.sql';

/** Used only after Content has consumed the proof for this exact revision
 * and its own native guard accepted the new author in this transaction.
 * A different command, a replacement grant, or loss of one of the two owner
 * roles aborts the entire acceptance, including the source and author writes.
 */
export async function moveContributionOwner(
  tx: CommandTransaction,
  input: {
    postId: string;
    threadId?: string;
    fromAccountId: string;
    toAccountId: string;
    originalTransactionId: string;
    transactionId: string;
    time: AuthoritativeTime;
  },
): Promise<void> {
  const command = currentCommand(tx);
  const { postId, threadId, fromAccountId, toAccountId, originalTransactionId, transactionId, time } = input;
  const route = routeOf(postId);
  if (
    route === null ||
    (threadId !== undefined && (routeOf(threadId) !== route || threadId === postId)) ||
    partitionOf(route) !== command.partition ||
    currentCommandReceipt(tx).kind !== 'content.contribution.claim' ||
    command.time !== time ||
    command.transactionId !== transactionId ||
    originalTransactionId === transactionId ||
    routeOf(fromAccountId) === null ||
    fromAccountId === toAccountId ||
    command.basis?.actorAccountId !== toAccountId ||
    command.basis.requestedBy !== null ||
    command.authorization?.mode !== 'execute' ||
    command.authorization.action !== 'account:update' ||
    command.authorization.resource.id !== toAccountId ||
    command.authorization.resource.route !== routeOf(toAccountId)
  )
    throw new GrantDeniedError();

  const resources = [{ id: postId, type: 'content.post' }];
  if (threadId) resources.push({ id: threadId, type: 'content.thread' });
  for (const { id, type } of resources.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const key = { route, resource_id: id };
    if (!(await lock.run(tx, key))) throw new GrantDeniedError();
    const moved = await moveOwner.run(tx, {
      ...key,
      resource_type: type,
      grant_role: type + '.owner',
      publisher: fromAccountId,
      claimant: toAccountId,
      original_transaction_id: originalTransactionId,
      transaction_id: transactionId,
      at: authoritativeTimeValue(time),
    });
    if (!moved || (Array.isArray(moved) && moved.length !== 1)) throw new GrantDeniedError();
  }
}
