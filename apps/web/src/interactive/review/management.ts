import type { InteractiveCall, InteractiveRequest, InteractiveSummary } from '@rezics/operations/interactive-post';
import type { Role } from './address';

export type Action = InteractiveRequest['decide']['decision'] | 'withdraw';
type Subject = Pick<InteractiveSummary, 'authorId' | 'state'>;

export function inspectable(role: Role, accountId: string, { authorId, state }: Subject) {
  return role === 'author' ? authorId === accountId : authorId !== accountId && state !== 'withdrawn';
}

export function actions(role: Role, accountId: string, submission: Subject): Action[] {
  if (!inspectable(role, accountId, submission)) return [];
  const { state } = submission;
  if (role === 'author') return state === 'pending' || state === 'approved' ? ['withdraw'] : [];
  if (state === 'pending') return ['approve', 'reject'];
  if (state === 'published') return ['suspend'];
  if (state === 'suspended') return ['restore'];
  return [];
}

const after = {
  approve: 'approved',
  reject: 'rejected',
  suspend: 'suspended',
  restore: 'published',
  withdraw: 'withdrawn',
} as const;

/** One confirmation pins one version, reason and key, including after a lost response. */
export function confirmedChange(call: InteractiveCall, submission: InteractiveSummary, action: Action, reason: string) {
  const { approvalId, version: expectedVersion, packageVersionId } = submission;
  const change = { approvalId, expectedVersion };
  const idempotencyKey = crypto.randomUUID();
  return async (signal: AbortSignal) => {
    const options = { signal, idempotencyKey };
    const receipt =
      action === 'withdraw'
        ? await call('withdraw', change, options)
        : await call('decide', { ...change, decision: action, reason }, options);
    if (
      receipt.approvalId !== approvalId ||
      receipt.packageVersionId !== packageVersionId ||
      receipt.version <= expectedVersion ||
      receipt.state !== after[action]
    )
      throw new Error('Unconfirmed review receipt');
    return receipt;
  };
}
