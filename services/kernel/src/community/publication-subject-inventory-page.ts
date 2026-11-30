import { createHash } from 'node:crypto';
import type { AccountActor } from '../request/access.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';

export const PUBLICATION_INVENTORY_PAGE_SIZE = 20;
export const PUBLICATION_INVENTORY_OBSERVATIONS = PUBLICATION_INVENTORY_PAGE_SIZE + 1;
const VIEW = 'community.publication.subject-inventory.v1';
// Candidate seek keys are random UUIDv4, not Realm/Subject owner UUIDv7/v8.
const SEEK_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function publicationInventoryCursorBinding(
  actor: AccountActor,
  subjectId: string,
  generation: string,
  languages: readonly string[],
): ListCursorBinding {
  const authority = createHash('sha256')
    .update(
      JSON.stringify([
        actor.clientId,
        actor.requestedBy,
        actor.authnEpoch,
        [...new Set(actor.scopes)].sort(),
        languages,
      ]),
    )
    .digest('base64url');
  return { route: VIEW, viewer: actor.accountId, query: { subjectId, generation, authority } };
}

/** Only an already disclosed row may become the seek anchor. */
export function encodePublicationInventoryCursor(
  ring: KeyRing,
  binding: ListCursorBinding,
  position: { epoch: number; seekKey: string },
  now: Date,
) {
  if (!SEEK_KEY.test(position.seekKey)) throw new TypeError('Invalid publication inventory seek key');
  return encodeListCursor(ring, binding, { epoch: position.epoch, after: [position.seekKey] }, now);
}

export async function decodePublicationInventoryCursor(
  ring: KeyRing,
  binding: ListCursorBinding,
  token: string,
  now: Date,
) {
  const decoded = await decodeListCursor(ring, binding, token, now);
  if (
    !decoded.ok ||
    decoded.after.length !== 1 ||
    typeof decoded.after[0] !== 'string' ||
    !SEEK_KEY.test(decoded.after[0])
  )
    return null;
  return { epoch: decoded.epoch, seekKey: decoded.after[0] };
}

/** Project one bounded, ordered window of exact admitted observations. The raw lookahead is
 * private; only an additional admitted row can establish a browser continuation, and only
 * actual exhaustion can establish a short page. An undetermined result is not a public outcome.
 */
export function provePublicationInventoryPage<T extends Readonly<{ seekKey: string }>>(
  admitted: readonly T[],
  scannedToEnd: boolean,
) {
  if (admitted.length > PUBLICATION_INVENTORY_OBSERVATIONS)
    throw new RangeError('Unbounded publication inventory observations');
  if (admitted.length <= PUBLICATION_INVENTORY_PAGE_SIZE) {
    if (!scannedToEnd) return { kind: 'undetermined' as const };
    return { kind: 'certified' as const, rows: admitted, anchor: null };
  }
  const rows = admitted.slice(0, PUBLICATION_INVENTORY_PAGE_SIZE);
  return { kind: 'certified' as const, rows, anchor: rows.at(-1)!.seekKey };
}
