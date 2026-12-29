import type { CommandAttempt } from '../command/command.ts';
import { commandAssignment } from './publishing-assignment.ts';

/** A scoped publication overrides only the commit fence's requester for this exact attempt.
 * The authenticated principal still owns the receipt. */
export function writeBasisRequestedBy(attempt: CommandAttempt): string | null {
  const { basis } = attempt;
  return basis ? (commandAssignment(attempt) ?? basis.requestedBy) : null;
}
