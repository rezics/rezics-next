import { registerTrash, consumeTrash } from '../command/trash.ts';
import type { CommandTransaction } from '../command/command.ts';
import { authoritativeTimeValue, currentCommand } from '../command/command.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { readSemanticLifecycle } from './lifecycle-state.ts';
import deleteContribution from './contribution-lifecycle-delete.sql';
import restoreContribution from './contribution-lifecycle-restore.sql';

/** Native source writer for the ordinary contribution command, after its existing original-revision
 * authorization. No actor, authorization callback, timestamp, disposition or document IDs are accepted.
 * Slot suppression/events stay with the contribution command and commit in this same transaction.
 */
export async function writeContributionRetentionLifecycle(
  tx: CommandTransaction,
  input: Readonly<{
    subject: string;
    candidate: string;
    state: 'active' | 'deleted';
    transactionId: string;
    deletionId?: string | null;
  }>,
): Promise<boolean> {
  const command = currentCommand(tx);
  const route = routeOf(input.subject);
  const accountId = command.basis?.actorAccountId;
  const action = input.state === 'deleted' ? 'statement:delete' : 'statement:restore';
  if (
    route === null ||
    routeOf(input.candidate) !== route ||
    command.partition !== partitionOf(route) ||
    command.authorization?.mode !== 'execute' ||
    command.authorization.action !== action ||
    command.authorization.resource.route !== route ||
    input.transactionId !== command.transactionId ||
    !accountId
  )
    throw new TypeError('Ordinary record lifecycle requires its native authorized contribution command');
  await tx.query('SELECT subject_id FROM semantic.subject WHERE route=$1 AND subject_id=$2 FOR UPDATE', [
    route,
    input.subject,
  ]);
  const evidence = await readSemanticLifecycle(tx, {
    target: { kind: 'candidate', subject: input.subject, candidate: input.candidate },
    accountId,
    nativeT: command.time,
  });
  if (evidence?.owner?.kind !== 'write_basis')
    throw new TypeError('Contribution has no exact original author evidence');
  const candidate = (
    await tx.query<{ revision: number; origin: 'compact' | 'proposal' }>(
      'SELECT revision,origin FROM semantic.candidate WHERE route=$1 AND subject_id=$2 AND candidate_id=$3 FOR UPDATE',
      [route, input.subject, input.candidate],
    )
  ).rows[0];
  if (!candidate) return false;
  if (evidence.state === input.state) return false;
  const at = authoritativeTimeValue(command.time);
  const target = { route, ownerId: accountId, kind: 'contribution', id: input.candidate, parentId: input.subject };
  if (input.state === 'active') {
    if (!(await consumeTrash(tx, { ...target, deletionId: input.deletionId ?? null })))
      throw new Error('record_restore_expired');
    const result = await restoreContribution.run(tx, {
      route,
      subject_id: input.subject,
      candidate_id: input.candidate,
    });
    if (!result) throw new Error('record_restore_expired');
    return true;
  }
  if (evidence.state !== 'active') throw new Error('record_restore_expired');
  const changed = await deleteContribution.run(tx, {
    route,
    subject_id: input.subject,
    candidate_id: input.candidate,
    revision: candidate.revision,
    transaction_id: command.transactionId,
    withdrawn_account_id: candidate.origin === 'proposal' ? evidence.owner.accountId : null,
    at,
  });
  if (!changed) throw new Error('record_lifecycle_changed');
  const generation = (
    await tx.query<{ deletion_generation: string }>(
      `SELECT deletion_generation::text FROM semantic.record_lifecycle
     WHERE route=$1 AND subject_id=$2 AND candidate_id=$3`,
      [route, input.subject, input.candidate],
    )
  ).rows[0]!.deletion_generation;
  await registerTrash(tx, { ...target, deletionId: generation });
  return true;
}
