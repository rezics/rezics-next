import * as v from 'valibot';

export const realmPolicyFields = {
  visibility: v.picklist(['public', 'protected']),
  discoverability: v.picklist(['listed', 'unlisted', 'hidden']),
  joinPolicy: v.picklist(['open', 'approval_required', 'invite_only', 'closed']),
};

const policy = v.object(realmPolicyFields);
export type RealmPolicy = v.InferOutput<typeof policy>;
export type JoinPolicy = RealmPolicy['joinPolicy'];

export const realmPresets = {
  public: { visibility: 'public', discoverability: 'listed', joinPolicy: 'open' },
  reviewed: { visibility: 'public', discoverability: 'listed', joinPolicy: 'approval_required' },
  private: { visibility: 'protected', discoverability: 'listed', joinPolicy: 'approval_required' },
  link: { visibility: 'protected', discoverability: 'unlisted', joinPolicy: 'approval_required' },
  invitation: { visibility: 'protected', discoverability: 'listed', joinPolicy: 'invite_only' },
  hidden: { visibility: 'protected', discoverability: 'hidden', joinPolicy: 'invite_only' },
  closed: { visibility: 'public', discoverability: 'listed', joinPolicy: 'closed' },
} as const satisfies Record<string, RealmPolicy>;

export function realmPolicyOf({ visibility, discoverability, joinPolicy }: RealmPolicy): RealmPolicy {
  return { visibility, discoverability, joinPolicy };
}

export function sameRealmPolicy(a: RealmPolicy, b: RealmPolicy) {
  return a.visibility === b.visibility && a.discoverability === b.discoverability && a.joinPolicy === b.joinPolicy;
}

export function validRealmPolicy({ visibility, discoverability, joinPolicy }: RealmPolicy) {
  if (visibility === 'public') return discoverability !== 'hidden';
  return joinPolicy !== 'open' && !(discoverability === 'hidden' && joinPolicy === 'approval_required');
}

export function hasPublicIntroduction(policy: RealmPolicy) {
  return policy.visibility === 'protected' && policy.discoverability !== 'hidden';
}

export function widensAudience(saved: RealmPolicy, draft: RealmPolicy) {
  if (saved.visibility === 'protected' && draft.visibility === 'public') return 'history';
  if (draft.discoverability !== 'hidden' && saved.discoverability === 'hidden') return 'introduction';
  if (draft.discoverability === 'listed' && saved.discoverability === 'unlisted') return 'listing';
  return null;
}
