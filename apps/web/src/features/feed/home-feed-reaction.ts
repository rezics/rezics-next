import { reactionProjectionCurrent, type ReactionObservation } from '../../threads/contract/reaction-recovery';
import type { FeedItem, FeedPage } from '../pages/home-feed-read';
import { ENABLED_CONTENT_VOTES, isEnabledContentVote } from '@rezics/client';
import type { FeedReaction } from './vote-control';

type FeedOrigin = { key: string; reader: string | null; isCurrent(): boolean };
// The installed Content thread, post and review rows carry reactionAdvice. The conditional turns a
// republication that drops the field into a type error here instead of a silent unavailable state.
type ReactionRow = Extract<FeedItem, { destination: { kind: 'thread' | 'post' } }>;
export const homeNativeReactionAdviceInstalled: 'reactionAdvice' extends keyof ReactionRow['summary'] ? true : false =
  true;
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** Bind only the exact target, current viewer slot and page watermark supplied by Kernel. */
export function homeFeedReaction(
  item: FeedItem,
  input: {
    signedIn: boolean;
    origin?: FeedOrigin;
    reactionsAsOf?: FeedPage['reactionsAsOf'];
    hasReactionFreshness?: boolean;
  },
): FeedReaction | undefined {
  const summary = item.summary;
  if (item.destination.kind === 'subject') {
    const projection = 'subjectReactions' in summary ? summary.subjectReactions : undefined;
    const id = item.destination.id;
    if (
      !projection ||
      item.key.owner !== 'semantic' ||
      item.key.id !== id ||
      summary.id !== id ||
      projection.target?.targetKind !== 'subject' ||
      projection.target.targetId !== id
    )
      return;
    const { counts, viewer, action } = projection;
    const current = input.origin?.isCurrent() ?? true;
    const guest = current && !input.signedIn && action === 'sign_in';
    const member = current && input.signedIn && viewer?.state === 'available';
    const complete = counts.state === 'available';
    return {
      target: { kind: 'subject', id },
      counts: complete ? counts.values : {},
      completeCounts: complete,
      value: member && isEnabledContentVote(viewer.kind) ? viewer.kind : null,
      ...(input.origin ? { reactionOrigin: input.origin } : {}),
      sourceWatermark: complete ? counts.asOf : null,
      personalReady: guest || (member && action === 'allowed'),
      signInAllowed: guest,
      allowedKinds: action === 'denied' ? [] : ENABLED_CONTENT_VOTES,
      optimistic: false,
      settleWithRead: false,
      allowDiscard: true,
    };
  }
  if (!input.hasReactionFreshness || input.reactionsAsOf === undefined) return;
  if (!('reactionTarget' in summary) || !summary.reactionTarget || !('reactions' in summary) || !summary.reactions)
    return;
  const target = summary.reactionTarget;
  const destinationMatches =
    (item.destination.kind === 'thread' && target.targetKind === 'thread' && target.targetId === item.destination.id) ||
    (item.destination.kind === 'post' && target.targetKind === 'post' && target.targetId === item.destination.postId);
  if (
    item.key.owner !== 'content' ||
    item.key.id !== target.targetId ||
    summary.id !== target.targetId ||
    !destinationMatches
  )
    return;
  const viewerSelection =
    'viewerReaction' in summary && Object.hasOwn(summary, 'viewerReaction') ? summary.viewerReaction : undefined;
  return {
    target: { kind: target.targetKind, id: target.targetId },
    counts: summary.reactions,
    value: input.signedIn && (input.origin?.isCurrent() ?? true) ? (viewerSelection ?? null) : null,
    ...(input.origin ? { reactionOrigin: input.origin } : {}),
    sourceWatermark: input.reactionsAsOf,
    ...nativeAdvice(item, input, viewerSelection !== undefined),
  };
}

/** Only a fresh, unambiguous projection of the original occurrence can close the retry. */
export function observedHomeVote(item: FeedItem, original: FeedPage, refreshed: FeedPage, wanted: ReactionObservation) {
  const rows = refreshed.feedItems.filter((row) => row.id === item.id);
  const row = rows[0];
  if (!row || rows.length !== 1 || row.source !== item.source || row.key.kind !== item.key.kind) return false;
  const reaction = (page: FeedPage, entry: FeedItem) =>
    homeFeedReaction(entry, {
      signedIn: true,
      hasReactionFreshness: Object.hasOwn(page, 'reactionsAsOf'),
      reactionsAsOf: page.reactionsAsOf,
    });
  const before = reaction(original, item);
  const after = reaction(refreshed, row);
  if (
    !before ||
    before.target.kind !== wanted.target ||
    before.target.id !== wanted.id ||
    !after?.personalReady ||
    after.target.kind !== wanted.target ||
    after.target.id !== wanted.id ||
    !reactionProjectionCurrent(after.sourceWatermark, before.sourceWatermark)
  )
    return false;
  // Display code maps unsupported subject reactions to a blank arrow. That cannot verify a clear.
  if (wanted.target === 'subject') {
    const viewer = 'subjectReactions' in row.summary ? row.summary.subjectReactions?.viewer : undefined;
    return viewer?.state === 'available' && viewer.kind === wanted.kind;
  }
  return after.value === wanted.kind;
}

/** Receive only closed native advice; facts never fill in a missing action slot. */
function nativeAdvice(
  item: FeedItem,
  input: { signedIn: boolean; origin?: FeedOrigin },
  viewerKnown: boolean,
): Partial<FeedReaction> {
  const unavailable = { personalReady: false, signInAllowed: false };
  if (
    !homeNativeReactionAdviceInstalled ||
    (input.signedIn && !viewerKnown) ||
    (input.origin && !input.origin.isCurrent())
  )
    return unavailable;
  const summary = record(item.summary);
  const advice = record(summary?.reactionAdvice);
  const target = record(advice?.target);
  const expected = record(summary?.reactionTarget);
  if (
    !advice ||
    !target ||
    !expected ||
    Object.keys(target).length !== 2 ||
    target.targetKind !== expected.targetKind ||
    target.targetId !== expected.targetId
  )
    return unavailable;
  if (advice.state === 'sign_in' && Object.keys(advice).length === 2)
    return { personalReady: !input.signedIn, signInAllowed: !input.signedIn };
  if (advice.state !== 'current' || !input.signedIn || Object.keys(advice).length !== 3) return unavailable;
  const allowed = advice.allowed;
  if (!Array.isArray(allowed) || !allowed.every(isEnabledContentVote) || new Set(allowed).size !== allowed.length)
    return unavailable;
  return {
    personalReady: allowed.length > 0,
    signInAllowed: false,
    allowedKinds: allowed,
    optimistic: false,
    settleWithRead: false,
    allowDiscard: true,
  };
}

export type HomeFeedReactionStatus = 'denied' | 'unavailable';

/** Describe missing or refused native advice without inferring permission from counts. */
export function homeFeedReactionStatus(
  item: FeedItem,
  reaction: FeedReaction | undefined,
): HomeFeedReactionStatus | undefined {
  if (
    !reaction ||
    (item.destination.kind !== 'thread' && item.destination.kind !== 'post' && item.destination.kind !== 'subject')
  )
    return;
  return reaction.allowedKinds?.length === 0 ? 'denied' : reaction.personalReady ? undefined : 'unavailable';
}
