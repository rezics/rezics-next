import { systemClock, type KernelClock } from '../clock.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { throwAccessUnavailable } from './unavailable.ts';
import { accessNativeWork, type AccessWorkAccounting } from './work.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import readStatement from './delegation-read.sql';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const referencePattern = new RegExp(`^urn:rezics:request:(${uuid}):(${uuid})$`);

/** Parse the reference only. Authorization must still resolve the native assignment. */
export function parseDelegationReference(value: string): { principalId: string; requestId: string } | null {
  const match = typeof value === 'string' ? referencePattern.exec(value) : null;
  return match && match[0] === value ? { principalId: match[1]!, requestId: match[2]! } : null;
}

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
