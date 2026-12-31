import { systemClock, type KernelClock } from '../clock.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { throwAccessUnavailable } from './unavailable.ts';
import { accessNativeWork, type AccessWorkAccounting } from './work.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import readStatement from './delegation-read.sql';
import { parseDelegationReference } from './contract/authentication.ts';
export { parseDelegationReference } from './contract/authentication.ts';

export type AssignmentEvidence =
  | { kind: 'none' }
  | { kind: 'unresolved' }
  | { kind: 'resolved'; principalId: string; assignedActorId: string; requestId: string; valid: string };

/** Separately anchored point read for trusted Auth issuance and other Access
 * consumers. A present but unresolvable principal never becomes absence.
 */
export async function readAssignment(
  client: AccessClient,
  requestedBy: string | null,
  assignedActorId: string,
  clock: KernelClock = systemClock,
  work?: AccessWorkAccounting,
): Promise<AssignmentEvidence> {
  if (requestedBy === null) return { kind: 'none' };
  const reference = parseDelegationReference(requestedBy);
  if (!reference || routeOf(assignedActorId) === null) return { kind: 'unresolved' };
  try {
    const input = {
      route: routeOf(reference.principalId)!,
      principal_id: reference.principalId,
      request_id: reference.requestId,
      actor_id: assignedActorId,
      at: clock().toISOString(),
    };
    const row = await accessNativeWork(work, 'assignment', input, {}, () =>
      nativeSourceQuery(client, readStatement, input, 'compiled', 'access_principal_assignment_v1'),
    );
    if (!row) return { kind: 'unresolved' };
    return { kind: 'resolved', ...reference, assignedActorId, valid: row.valid };
  } catch (error) {
    throwAccessUnavailable(error);
    return { kind: 'unresolved' };
  }
}
