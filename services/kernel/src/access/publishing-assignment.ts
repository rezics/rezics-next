import type { CommandAttempt } from '../command/command.ts';

/** Written only by a successful scoped authorization. This is provenance for
 * the commit fence, never an authentication input or a change of receipt owner. */
const assignments = new WeakMap<CommandAttempt, string>();

export function recordCommandAssignment(attempt: CommandAttempt, accountId: string, grantId: string): void {
  if (
    !attempt.basis?.actorAccountId ||
    attempt.basis.requestedBy !== null ||
    attempt.basis.actorAccountId === accountId ||
    assignments.has(attempt)
  )
    throw new TypeError('Invalid command assignment');
  assignments.set(attempt, `urn:rezics:request:${accountId}:${grantId}`);
}

export function commandAssignment(attempt: CommandAttempt): string | undefined {
  return assignments.get(attempt);
}
