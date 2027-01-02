import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { Approval } from './asset-shop-contract.ts';
import { benefitKey } from './asset-shop-model.ts';

const closed = { additionalProperties: false } as const;
const pin = { offer: t.String(), benefit: t.String() };
const time = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const member = t.Integer({ minimum: 0, maximum: 63 });
const gift = t.Object(
  {
    ...pin,
    kind: t.Literal('gift'),
    eligible: t.Boolean(),
    expiresAt: time,
    recipientEligible: t.Boolean(),
    recipientAlreadyOwns: t.Boolean(),
    events: t.Array(
      t.Object(
        {
          at: time,
          action: t.Union([t.Literal('accept'), t.Literal('decline'), t.Literal('refund'), t.Literal('inspect')]),
        },
        closed,
      ),
      { minItems: 1, maxItems: 128 },
    ),
  },
  closed,
);
const household = t.Object(
  {
    ...pin,
    kind: t.Literal('household'),
    eligible: t.Boolean(),
    concurrentCopies: t.Integer({ minimum: 1, maximum: 64 }),
    members: t.Array(t.Object({ child: t.Boolean(), guardianAllows: t.Boolean() }, closed), {
      minItems: 1,
      maxItems: 64,
    }),
    events: t.Array(
      t.Object(
        {
          member,
          action: t.Union([t.Literal('start'), t.Literal('stop'), t.Literal('leave'), t.Literal('block')]),
        },
        closed,
      ),
      { minItems: 1, maxItems: 128 },
    ),
  },
  closed,
);

/** Evaluate a proposed policy against one immutable benefit. Synthetic member slots are not account IDs.
 * There are no purchases, mutation commands, invitations, release URLs or access grants here. */
export function previewSharing(offer: Approval, scenario?: unknown) {
  const benefit = benefitKey(offer);
  const base = {
    offer: offer.id,
    benefit,
    targetId: offer.targetId,
    license: offer.license.name,
    giftingAvailable: false,
    householdAvailable: false,
  };
  if (scenario === undefined) return base;
  if (!Value.Check(t.Union([gift, household]), scenario) || scenario.offer !== offer.id || scenario.benefit !== benefit)
    throw new Error('Review the proposed policy and exact licence again.');
  if (!scenario.eligible) return { ...base, preview: 'ineligible' };
  if (scenario.kind === 'gift') {
    let previous = -1;
    let state: 'pending' | 'accepted' | 'declined' | 'expired' | 'refunded' = 'pending';
    const preview = scenario.events.map(({ at, action }) => {
      if (at < previous) throw new Error('Use chronological gift events.');
      previous = at;
      if (state === 'pending' && at >= scenario.expiresAt) state = 'expired';
      if (action === 'inspect') return { at, action, state };
      if (state !== 'pending') return { at, action, state, blocked: 'no_pending_gift' };
      if (action === 'refund') state = 'refunded';
      else if (action === 'decline') state = 'declined';
      else if (!scenario.recipientEligible) return { at, action, state, blocked: 'recipient_ineligible' };
      else if (scenario.recipientAlreadyOwns) return { at, action, state, blocked: 'already_owned' };
      else state = 'accepted';
      return { at, action, state };
    });
    return { ...base, preview };
  }
  const sessions = new Set<number>();
  const left = new Set<number>();
  const blocked = new Set<number>();
  const preview = scenario.events.map(({ member, action }) => {
    const slot = scenario.members[member];
    if (!slot) throw new Error('Choose a synthetic household member index.');
    const result = { member, action, saveSlot: member };
    if (left.has(member)) return { ...result, blocked: 'membership_ended' };
    if (action === 'leave') left.add(member);
    if (action === 'block') blocked.add(member);
    if (action !== 'start') sessions.delete(member);
    else if (blocked.has(member) || (slot.child && !slot.guardianAllows))
      return { ...result, blocked: 'guardian_or_member_restriction' };
    else if (!sessions.has(member) && sessions.size >= scenario.concurrentCopies)
      return { ...result, blocked: 'all_copies_in_use' };
    else sessions.add(member);
    return { ...result, active: sessions.has(member), copiesInUse: sessions.size };
  });
  return { ...base, preview };
}
