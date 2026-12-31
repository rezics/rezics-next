import { routeOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS as bits,
  LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
  type HistoryArtifact,
  type HistoryBarrier,
} from '../contract/index.ts';

/** Internal registry owner label; the native command name and receipt ID remain unchanged. */
export const LIBRARY_BULK_TARGET_HISTORY_OWNER = 'library.collection-bulk.target';

/** Access supplies the actor and possibly a distinct delegating principal. A Collection can
 * add one curator. Early refusals that never read a Collection have no curator copy. */
export function bulkTargetWriter(artifact: HistoryArtifact, barrier: HistoryBarrier, follow = false) {
  const { accounts } = artifact;
  const actor = accounts.find((ref) => ref.roles & bits.actor);
  const principal = accounts.find((ref) => ref.roles & bits.principal);
  const owner = accounts.find((ref) => ref.roles & bits.owner);
  if (
    !actor ||
    !principal ||
    accounts.length > 3 ||
    new Set(accounts.map((ref) => ref.accountId)).size !== accounts.length ||
    !accounts.some((ref) => ref.accountId === barrier.accountId && ref.accountRoute === barrier.accountRoute)
  )
    return;
  for (const ref of accounts) {
    const expected =
      (ref === actor ? bits.actor | (principal === actor ? 0 : bits.delegate) | (follow ? bits.subject : 0) : 0) |
      (ref === principal ? bits.principal : 0) |
      (ref === owner ? bits.owner : 0);
    if (
      !expected ||
      routeOf(ref.accountId) !== ref.accountRoute ||
      (ref.roles & ~(ref === actor ? bits['acting-human'] : 0)) !== expected
    )
      return;
  }
  return { actor, principal, owner };
}

export function bulkTargetLocator(partition: number, principalId: string, storageKey: string) {
  const token = /^rk1\.(0|[1-9][0-9]{0,2})\.([A-Za-z0-9_-]{43})$/.exec(storageKey);
  if (!token || Number(token[1]) > 255) return;
  const bytes = Buffer.from(token[2]!, 'base64url');
  if (bytes.toString('base64url') !== token[2]) return;
  return {
    artifactType: 'command-receipt/v1',
    partitionNo: partition,
    principalKind: 'account',
    principalId,
    commandKindId: LIBRARY_BULK_TARGET_COMMAND_KIND_ID,
    keyVersion: Number(token[1]),
    keyToken: bytes.toString('hex'),
  } as const;
}
