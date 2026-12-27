import { createHash } from 'node:crypto';
import type { Actor } from '../request/access.ts';

// A skipped Post is evidence only for this reader. A different client or
// delegated scope set on the same account may be able to read it.
export function discussionCursorReader(actor: Actor) {
  if (actor.kind === 'anonymous') return 'anonymous';
  const scopes = [...new Set(actor.scopes)].sort();
  return createHash('sha256')
    .update(JSON.stringify([actor.accountId, actor.clientId, actor.requestedBy, actor.authnEpoch, scopes]))
    .digest('base64url');
}
