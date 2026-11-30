import type { FeedItem, FeedPage } from '../pages/home-feed-read';
import { reactionKinds, type ReactionKind } from '@rezics/ui/reaction-kinds';
import type { FeedReaction } from './vote-control';

type FeedOrigin = { key: string; reader: string | null; isCurrent(): boolean };
// The installed Content thread, post and review rows carry reactionAdvice. The conditional turns a
// republication that drops the field into a type error here instead of a silent unavailable state.
type ReactionRow = Extract<FeedItem, { destination: { kind: 'thread' | 'post' } }>;
export const homeNativeReactionAdviceInstalled: 'reactionAdvice' extends keyof ReactionRow['summary'] ? true : false =
  true;
const isReactionKind = (value: unknown): value is ReactionKind => reactionKinds.some((kind) => kind === value);
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** Expose the mounted source value to the action bar without declaring a browser copy of Kernel's contract. */
export function homeFeedSubjectReactionProjection(item: FeedItem): unknown {
  if (item.destination.kind !== 'subject' || item.key.owner !== 'semantic' || !('subjectReactions' in item.summary))
    return undefined;
  const projection = item.summary.subjectReactions;
  const target = record(record(projection)?.target);
  if (
    target?.targetKind !== 'subject' ||
    target.targetId !== item.destination.id ||
    target.targetId !== item.key.id ||
    target.targetId !== item.summary.id
  )
    return undefined;
  return projection;
}

function subjectCounts(counts: Record<string, unknown> | undefined) {
  if (counts?.state !== 'available') return;
  const raw = record(counts.values);
  if (!raw) return;
  let asOf: NonNullable<FeedReaction['sourceWatermark']> | null = null;
  if (counts.asOf !== null) {
    const mark = record(counts.asOf);
    if (
      !mark ||
      typeof mark.epoch !== 'number' ||
      !Number.isSafeInteger(mark.epoch) ||
      mark.epoch < 1 ||
      typeof mark.position !== 'string' ||
      !/^[1-9][0-9]*$/.test(mark.position)
    )
      return;
    asOf = { epoch: mark.epoch, position: mark.position };
  }
  const values: Partial<Record<ReactionKind, number>> = {};
  for (const [kind, count] of Object.entries(raw)) {
    if (!isReactionKind(kind) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) return;
    values[kind] = count;
  }
  return { asOf, values };
}

function subjectReaction(item: FeedItem, projection: unknown, input: { signedIn: boolean; origin?: FeedOrigin }) {
  if (item.destination.kind !== 'subject') return;
  const state = record(!input.origin || input.origin.isCurrent() ? projection : undefined);
  const countState = record(state?.counts);
  const counts = subjectCounts(countState);
  const viewer = record(state?.viewer);
  const selected =
    viewer?.state === 'available' && (viewer.kind === null || isReactionKind(viewer.kind)) ? viewer.kind : undefined;
  const admittedCounts = counts !== undefined || countState?.state === 'unavailable';
  const signInAllowed = !input.signedIn && admittedCounts && state?.action === 'sign_in';
  return {
    target: { kind: 'subject' as const, id: item.destination.id },
    counts: counts?.values ?? {},
    countsAvailable: counts !== undefined,
    viewerAvailable: input.signedIn && selected !== undefined,
    value: input.signedIn ? (selected ?? null) : null,
    ...(input.origin ? { reactionOrigin: input.origin } : {}),
    personalReady:
      signInAllowed || (input.signedIn && admittedCounts && state?.action === 'allowed' && selected !== undefined),
    signInAllowed,
    sourceWatermark: counts?.asOf ?? null,
    settleWithRead: true,
    queueChanges: false,
    optimistic: false,
  };
}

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
  if (item.destination.kind === 'subject') return subjectReaction(item, homeFeedSubjectReactionProjection(item), input);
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
    !destinationMatches ||
    (input.signedIn && !Object.hasOwn(summary, 'viewerReaction'))
  )
    return;
  return {
    target: { kind: target.targetKind, id: target.targetId },
    counts: summary.reactions,
    value:
      input.signedIn && (input.origin?.isCurrent() ?? true) && 'viewerReaction' in summary
        ? (summary.viewerReaction ?? null)
        : null,
    ...(input.origin ? { reactionOrigin: input.origin } : {}),
    sourceWatermark: input.reactionsAsOf,
    ...nativeAdvice(item, input),
  };
}

/** Receive only closed native advice; facts never fill in a missing action slot. */
function nativeAdvice(item: FeedItem, input: { signedIn: boolean; origin?: FeedOrigin }): Partial<FeedReaction> {
  const unavailable = { personalReady: false, signInAllowed: false };
  if (!homeNativeReactionAdviceInstalled || (input.origin && !input.origin.isCurrent())) return unavailable;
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
  if (!Array.isArray(allowed) || !allowed.every(isReactionKind) || new Set(allowed).size !== allowed.length)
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
  input: { signedIn: boolean; reaction: FeedReaction | undefined },
): HomeFeedReactionStatus | undefined {
  if (item.destination.kind === 'thread' || item.destination.kind === 'post')
    return input.reaction?.allowedKinds?.length === 0
      ? 'denied'
      : input.reaction?.personalReady
        ? undefined
        : 'unavailable';
  if (item.destination.kind !== 'subject') return;

  const action = record(homeFeedSubjectReactionProjection(item))?.action;
  if (action === 'denied') return 'denied';
  if (!input.reaction?.personalReady) return 'unavailable';
  return;
}
