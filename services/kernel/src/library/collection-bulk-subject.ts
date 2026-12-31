import { DurableInitiatorUnavailableError, GrantDeniedError } from '../access/contract/errors.ts';
import type { CommandAttempt } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import readSubjectReference from '../semantic/read-subject-reference.sql';
import { commandAccessContext } from './access-port.ts';
import type { BulkDependencies, TargetCommand } from './bulk-contract.ts';
import { resolveSubject } from './subject-anchor.ts';

/** Durable actors are action-bound. Restore the original initiator for this exact
 * reference independently of the effect, at the same live command time. */
export async function restoreBulkSubjectReader(
  deps: BulkDependencies,
  command: TargetCommand,
  attempt: CommandAttempt,
  deadline = command.deadline,
) {
  const id = command.target.subjectId;
  if (id === null) throw new TypeError('A bulk Subject read requires a captured Subject');
  const route = routeOf(id);
  if (route === null) return null;
  let inspected = false;
  let reader: AccountActor;
  try {
    reader = await deps.initiators.restoreInitiator(
      {
        operation: command.source,
        action: 'subject:read',
        anchor: {
          resource: { route, id, eligibility: subjectReadEligibility({ route, id }) },
          async validate(client) {
            const reference = await nativeSourceQuery(client, readSubjectReference, { route, subject_id: id });
            inspected = true;
            return reference?.id === id;
          },
        },
        context: { pool: deps.pool, deadline },
      },
      attempt.time,
    );
  } catch (error) {
    // A missing or refused reference affects one target. Earlier failures in
    // creation proof, consent or account restoration must still stop the run.
    if (inspected && error instanceof DurableInitiatorUnavailableError) return null;
    throw error;
  }
  if (
    !attempt.basis ||
    reader.accountId !== attempt.basis.actorAccountId ||
    reader.clientId !== attempt.basis.clientId ||
    reader.requestedBy !== attempt.basis.requestedBy
  )
    throw new DurableInitiatorUnavailableError();
  return reader;
}

export async function resolveBulkSubject(
  deps: BulkDependencies,
  command: TargetCommand,
  attempt: CommandAttempt,
  deadline = command.deadline,
) {
  const reader = await restoreBulkSubjectReader(deps, command, attempt, deadline);
  if (!reader || command.target.subjectId === null) return null;
  try {
    return await resolveSubject(
      deps,
      reader,
      command.target.subjectId,
      attempt.time,
      commandAccessContext({ pool: deps.pool, deadline }, attempt),
    );
  } catch (error) {
    if (error instanceof GrantDeniedError) return null;
    throw error;
  }
}
