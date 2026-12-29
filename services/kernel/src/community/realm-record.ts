import { REACTION_KINDS } from '../content/events.ts';
import type { RealmContinuity } from './contract/index.ts';
import { realmPresentation } from './presentation.ts';
import { realmPolicy } from './realm-policy.ts';
import { realmAppIds } from './realm-apps.ts';
import type { RealmView } from './realm.ts';
import type { RealmVotes } from './realm-votes.ts';
import type { ActiveRealmHead } from './active-realm-head.ts';

export function voteMap(value: unknown, invalid: new () => Error): RealmVotes {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new invalid();
  const source = value as Record<string, unknown>;
  const present = Object.keys(source);
  if (present.length > 7) throw new invalid();
  const votes: Partial<Record<(typeof REACTION_KINDS)[number], 1 | -1>> = {};
  for (const kind of REACTION_KINDS) {
    if (!Object.hasOwn(source, kind)) continue;
    const weight = source[kind];
    if (weight !== 1 && weight !== -1) throw new invalid();
    votes[kind] = weight;
  }
  if (Object.keys(votes).length !== present.length) throw new invalid();
  return Object.freeze(votes);
}

export function realmContinuityView(row: {
  ownership_state: string;
  orphaned_at: string | null;
  claim_eligible_at: string | null;
}): RealmContinuity {
  if (row.ownership_state !== 'owned' && row.ownership_state !== 'orphaned')
    throw new Error('Invalid native Realm ownership decision');
  return {
    ownershipState: row.ownership_state,
    orphanedAt: row.orphaned_at === null ? null : new Date(row.orphaned_at).toISOString(),
    claimEligibleAt: row.claim_eligible_at === null ? null : new Date(row.claim_eligible_at).toISOString(),
    governanceReadOnly: row.ownership_state === 'orphaned',
  };
}

export function realmRecord(row: ActiveRealmHead): RealmView {
  return {
    ...realmContinuityView(row),
    realmId: row.realm_id,
    address: row.address,
    state: row.state,
    ...realmPolicy(
      {
        visibility: row.visibility,
        discoverability: row.discoverability,
        joinPolicy: row.join_policy,
        publicDescription: row.public_description,
      },
      TypeError,
    ),
    contextId: row.context_id,
    headRevisionId: row.head_revision_id,
    createdAt: new Date(row.created_at).toISOString(),
    creator: row.creator,
    predecessor: row.predecessor,
    title: row.title,
    summary: row.summary,
    revisionCreatedAt: new Date(row.revision_created_at).toISOString(),
    author: row.author,
    votes: voteMap(row.votes, TypeError),
    presentation: realmPresentation(row.presentation),
    ...(row.app_ids.length ? { appIds: realmAppIds(row.app_ids, TypeError) } : {}),
  };
}
