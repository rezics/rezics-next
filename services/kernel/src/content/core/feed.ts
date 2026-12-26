import {
  FEED_ACCOUNT_BATCH_LIMIT,
  FEED_AUTHOR_KEYS_PER_CANDIDATE,
  FEED_CANDIDATE_LIMIT,
  FEED_CONTINUE_CANDIDATES,
  FEED_CONTINUE_WIDTH,
  FEED_DISCOVERY_CANDIDATES_PER_RESULT,
  FEED_DISCOVERY_FIXED_CANDIDATES,
  FEED_LANES,
  FEED_PAGE_LIMIT,
  FEED_REALM_BOARD_KEYS_PER_CANDIDATE,
  FEED_REALM_FIXED_KEYS,
  FeedBoundExceededError,
  FeedRefusedError,
  type FeedItem,
  type FeedLane,
  type FeedLaneCandidate,
  type FeedPosition,
  type FeedSourceState,
  type FeedStream,
} from '../contract/index.ts';

/** Reserve native raw work before any lane starts. A Continue page leaves two
 * full 2D+1 windows. Two focused reads divide the variable cost equally. */
export function feedDiscoveryBudget(discovery: number, continued: boolean, focused = false): number {
  if (!discovery) return 0;
  if (continued) return 2 * (2 * discovery + 1);
  const variable = FEED_DISCOVERY_CANDIDATES_PER_RESULT * discovery;
  return (focused ? variable / 2 : variable) + FEED_DISCOVERY_FIXED_CANDIDATES;
}

export function feedCandidateBound(discovery: number, following: number, continued: boolean): number {
  return feedDiscoveryBudget(discovery, continued) + following + (continued ? FEED_CONTINUE_CANDIDATES : 0);
}

export function feedLaneWidths(
  input: Readonly<{ stream: FeedStream; personal: boolean; limit: number; explore?: boolean }>,
): Readonly<{
  discovery: number;
  following: number;
  continued: boolean;
}> {
  if (input.explore)
    return { discovery: input.limit, following: Math.min(4, Math.floor(input.limit / 3)), continued: false };
  const following =
    input.stream === 'following' ? input.limit : Math.max(1, Math.ceil((input.limit - FEED_CONTINUE_WIDTH) / 2));
  return {
    discovery: input.stream === 'home' ? input.limit : 0,
    following: input.personal ? following : 0,
    continued: input.personal && input.stream === 'home',
  };
}

export function admitFeedCandidateReservation(
  input: Readonly<{
    discovery: number;
    following: number;
    continued: boolean;
    realmSelected: boolean;
    focused?: boolean;
  }>,
): number {
  const candidateBound =
    feedCandidateBound(input.discovery, input.following, input.continued) +
    (input.focused ? FEED_DISCOVERY_FIXED_CANDIDATES : 0);
  const authorKeys = input.following * FEED_AUTHOR_KEYS_PER_CANDIDATE;
  const realmKeys = input.realmSelected
    ? FEED_REALM_FIXED_KEYS + input.following * FEED_REALM_BOARD_KEYS_PER_CANDIDATE
    : 0;
  if (input.following > FEED_ACCOUNT_BATCH_LIMIT || candidateBound + authorKeys + realmKeys > FEED_CANDIDATE_LIMIT)
    throw new FeedBoundExceededError();
  return candidateBound;
}

export function canonicalFeedObject(item: FeedItem): string {
  const owner = item.key.owner === 'library' && item.key.kind === 'collection' ? 'commerce' : item.key.owner;
  return `${owner}:${item.key.id}`;
}

export function initialFeedPosition(
  input: Readonly<{
    stream: FeedStream;
    personal: boolean;
    boundary: string;
  }>,
): FeedPosition {
  return {
    boundary: input.boundary,
    turn: 0,
    discovery: input.stream === 'home' ? null : false,
    following: input.personal ? null : false,
    continue: input.personal && input.stream === 'home' ? null : false,
    resume: null,
  };
}

export function initialFeedSources(input: Readonly<{ stream: FeedStream; personal: boolean }>): Readonly<{
  discovery: FeedSourceState;
  following: FeedSourceState;
  continue: FeedSourceState;
}> {
  return {
    discovery: input.stream === 'home' ? 'ready' : 'not_requested',
    following: input.personal ? 'ready' : 'not_requested',
    continue: input.personal && input.stream === 'home' ? 'ready' : 'not_requested',
  };
}

export function rejectFeedKindMismatches(
  lanes: Record<FeedLane, FeedLaneCandidate[]>,
  kind: string | undefined,
): Record<FeedLane, FeedLaneCandidate[]> {
  if (kind === undefined) return lanes;
  for (const lane of FEED_LANES)
    for (const candidate of lanes[lane])
      if (candidate.item && candidate.item.key.kind !== kind) (candidate as { item: FeedItem | null }).item = null;
  return lanes;
}

export function mergeFeedLanes(
  input: Readonly<{
    lanes: Record<FeedLane, readonly FeedLaneCandidate[]>;
    turn: number;
    limit: number;
  }>,
): Readonly<{ items: FeedItem[]; offsets: Record<FeedLane, number>; turn: number }> {
  const preferred = new Map<string, FeedLane>();
  for (const lane of FEED_LANES)
    for (const candidate of input.lanes[lane])
      if (candidate.item && !preferred.has(canonicalFeedObject(candidate.item)))
        preferred.set(canonicalFeedObject(candidate.item), lane);
  const offsets: Record<FeedLane, number> = { continue: 0, following: 0, discovery: 0 };
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  // Reserve every eligible private row before using spare places. Keep the
  // ordinary round-robin opportunity for Discovery even on very small pages.
  const privateCount = [...preferred.values()].filter((lane) => lane !== 'discovery').length;
  let discoverySlots = Math.max(1, input.limit - privateCount);
  let turn = input.turn;
  let remaining = FEED_LANES.reduce((sum, lane) => sum + input.lanes[lane].length, 0);
  while (remaining && items.length < input.limit) {
    const lane = FEED_LANES[turn]!;
    turn = (turn + 1) % 3;
    if (lane === 'discovery' && !discoverySlots) continue;
    const candidate = input.lanes[lane][offsets[lane]];
    if (!candidate) continue;
    offsets[lane]++;
    remaining--;
    const item = candidate.item;
    if (item && preferred.get(canonicalFeedObject(item)) === lane && !seen.has(canonicalFeedObject(item))) {
      seen.add(canonicalFeedObject(item));
      items.push(item);
      if (lane === 'discovery' && --discoverySlots === 0) remaining -= input.lanes.discovery.length - offsets.discovery;
    }
  }
  return { items, offsets, turn };
}

export function advanceFeedFrontier(
  input: Readonly<{
    position: FeedPosition;
    loaded: FeedPosition;
    lanes: Record<FeedLane, readonly FeedLaneCandidate[]>;
    offsets: Record<FeedLane, number>;
    turn: number;
    continueFingerprint: string;
  }>,
): FeedPosition {
  const next: {
    -readonly [K in keyof FeedPosition]: FeedPosition[K];
  } = { ...input.loaded };
  for (const lane of FEED_LANES) {
    if (input.offsets[lane] === input.lanes[lane].length) continue;
    next[lane] = input.position[lane];
    if (lane === 'discovery' && input.offsets.discovery > 0) {
      const after = input.lanes.discovery[input.offsets.discovery - 1]!.after;
      if (!after) throw new FeedRefusedError('dependency_unavailable');
      next.discovery = after;
    }
    if (lane === 'continue') next.resume = input.position.resume;
    if (lane === 'continue' && input.offsets.continue > 0)
      next.resume = {
        fingerprint: input.continueFingerprint,
        after: input.lanes.continue[input.offsets.continue - 1]!.after!,
      };
  }
  next.turn = input.turn;
  return next;
}

export function rewindFeedLanes(items: FeedItem[], affected: ReadonlySet<FeedLane>): FeedItem[] {
  return items.filter((item) => !affected.has(item.source as FeedLane));
}

export function feedHasReadyFrontier(
  next: FeedPosition,
  sources: Readonly<{ discovery: FeedSourceState; following: FeedSourceState; continue: FeedSourceState }>,
): boolean {
  return FEED_LANES.some((lane) => next[lane] !== false && sources[lane] === 'ready');
}

export function admitFeedPageLimit(limit: number | undefined): number {
  const value = limit ?? FEED_PAGE_LIMIT;
  if (!Number.isInteger(value) || value < 1 || value > FEED_PAGE_LIMIT) throw new RangeError('invalid_request');
  return value;
}

export function isDiscoveryReview(
  item: FeedItem,
): item is Extract<FeedItem, { source: 'discovery'; key: { owner: 'content'; kind: 'review' } }> {
  return item.source === 'discovery' && item.key.owner === 'content' && item.key.kind === 'review';
}

export function isFollowingThread(
  item: FeedItem,
): item is Extract<FeedItem, { source: 'following'; key: { owner: 'content'; kind: 'thread' } }> {
  return item.source === 'following' && item.key.owner === 'content' && item.key.kind === 'thread';
}

export function isFollowingPost(
  item: FeedItem,
): item is Extract<FeedItem, { source: 'following'; key: { owner: 'content'; kind: 'post' } }> {
  return item.source === 'following' && item.key.owner === 'content' && item.key.kind === 'post';
}
