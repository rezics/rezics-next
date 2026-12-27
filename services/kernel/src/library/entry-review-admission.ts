import { GrantDeniedError } from '../access/contract/errors.ts';
import type { AccountActor, Actor } from '../request/access.ts';

/** Review and application both inspect existing personal data and prepare changes. */
export const ENTRY_REVIEW_ACTIONS = Object.freeze(['library_entry:read', 'library_entry:update'] as const);

export function requireEntryReviewer(actor: Actor): AccountActor {
  if (actor.kind !== 'account' || !ENTRY_REVIEW_ACTIONS.every((action) => actor.scopes.includes(action)))
    throw new GrantDeniedError();
  return actor;
}
