import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { systemClock, type KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { isOrdinalKey, MAX_ORDINAL_KEY_LENGTH } from './ordinal.ts';

const lifetime = 8 * 60 * 60_000;
type Parent = {
  id: string;
  curatorAccountId: string | null;
  membershipKind: string;
  sourceGeneration: string;
  revision: number;
  orderEpoch: number;
  visibility: string;
};

type FilterBasis = {
  query: string;
  epoch: number;
  basis: string;
  capture: string;
  revision: string;
  fence: string;
};

export type CollectionReview = ReturnType<typeof collectionReview>;
type Saved = { kid: number; seek: string; until: number };

// A native seal authenticates the owner and source but leaves its payload readable.
// Protect the seek inside it, as for Content's hosted release cursors.
function positionKey(tokens: KeyRing, kid: number) {
  const key = tokens.keys.get(kid);
  if (!key || key.byteLength < 32) throw new ProblemError('invalid_cursor');
  return createHmac('sha256', key).update('library.collection.review.encryption.v1').digest();
}

function protect(tokens: KeyRing, key: string, until: number): Saved {
  const kid = tokens.current;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', positionKey(tokens, kid), iv);
  // Both a Subject UUID and any legal ordinal fit in this fixed width.
  const payload = Buffer.concat([cipher.update(key.padEnd(MAX_ORDINAL_KEY_LENGTH), 'utf8'), cipher.final()]);
  const seek = Buffer.concat([iv, cipher.getAuthTag(), payload]).toString('base64url');
  return { kid, seek, until };
}

function readSeek(tokens: KeyRing, saved: Saved) {
  try {
    const data = Buffer.from(saved.seek, 'base64url');
    if (data.length !== 28 + MAX_ORDINAL_KEY_LENGTH) throw new Error();
    const reader = createDecipheriv('aes-256-gcm', positionKey(tokens, saved.kid), data.subarray(0, 12));
    reader.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([reader.update(data.subarray(28)), reader.final()])
      .toString('utf8')
      .trimEnd();
  } catch {
    throw new ProblemError('invalid_cursor');
  }
}

// A curator can revisit a few exact pages while reviewing a large list. No ordinary
// cursor is accepted here. Never put private filter dependencies or hidden IDs in a seal payload.
export function collectionReview(
  { tokens, clock = systemClock }: { tokens: KeyRing; clock?: KernelClock },
  actor: AccountActor,
  parent: Parent,
  request: {
    reviewRevision: number;
    reviewUntil: number;
    limit?: number;
    view?: string;
    filter?: string;
    sort?: string;
    cursor?: string | null;
  },
) {
  if (
    parent.membershipKind !== 'curated' ||
    request.view !== 'BASIC' ||
    request.limit !== 100 ||
    (request.filter === undefined ? request.sort !== undefined : request.sort !== 'id')
  )
    throw new ProblemError('unsupported_query');
  if (request.reviewRevision !== parent.revision) throw new ProblemError('stale_cursor');
  const basis = (source: Parent) =>
    JSON.stringify([
      source.id,
      source.membershipKind,
      source.curatorAccountId,
      source.visibility,
      source.revision,
      source.sourceGeneration,
      source.orderEpoch,
    ]);
  const original = basis(parent);
  let until = Math.min(request.reviewUntil, clock().getTime() + lifetime);
  const viewer = [actor.accountId, actor.authnEpoch, actor.clientId, actor.requestedBy, [...actor.scopes].sort()];
  function check(current: Parent) {
    if (!Number.isSafeInteger(until) || clock().getTime() >= until) throw new ProblemError('invalid_cursor');
    if (current.curatorAccountId !== actor.accountId) throw new ProblemError('not_found');
    if (basis(current) !== original) throw new ProblemError('stale_cursor');
  }
  check(parent);
  function position(filter?: FilterBasis) {
    if ((filter === undefined) !== (request.filter === undefined)) throw new ProblemError('unsupported_query');
    // The current parent and every native filter check bind this position.
    // No filter, private capture or owner dependency is serialized into the token.
    const scope =
      'library.collection.review.v1\0' +
      JSON.stringify([
        viewer,
        original,
        request.reviewUntil,
        request.view,
        request.limit,
        request.filter,
        request.sort,
        filter,
      ]);
    const now = clock().getTime();
    if (!Number.isSafeInteger(now) || until <= now) throw new ProblemError('invalid_cursor');
    let after: string | null = null;
    if (request.cursor != null) {
      const saved = unseal(tokens, scope, request.cursor) as Saved | undefined;
      if (!saved) throw new ProblemError('stale_cursor');
      if (!Number.isSafeInteger(saved.until) || saved.until <= now || saved.until > until)
        throw new ProblemError('invalid_cursor');
      until = saved.until;
      after = readSeek(tokens, saved);
      if (filter ? routeOf(after) === null : !isOrdinalKey(after)) throw new ProblemError('invalid_cursor');
    }
    return {
      after,
      next: (key: string) => {
        if (clock().getTime() >= until) throw new ProblemError('invalid_cursor');
        return seal(tokens, scope, protect(tokens, key, until));
      },
    };
  }
  return { check, position };
}
