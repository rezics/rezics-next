import { positionKey } from '../../feeds/position-key';
import { advanceFeedTrail, previousPosition } from '../../feeds/feed-trail';
import { startTrail, type PageTrail } from '../../search/visited-pages';
import { hashKey, QueryClient } from '@tanstack/react-query';
import type { FeedPage as InstalledFeedPage, KernelClient } from '@rezics/client';
import { parseDiscoveryFilter } from '@rezics/filter';
import { isPlatformClosedError } from '../../kernel/platform-closed';

/** Home reads consume the installed, owner-composed Content response contract. */
export type FeedPage = InstalledFeedPage;
export type FeedItem = FeedPage['feedItems'][number];
export type FeedStream = 'home' | 'following';
export type FeedInput = {
  stream: FeedStream;
  /** Local identity only. Explicit phrases never enter history, query keys or saved places. */
  profile?: string;
  cursor?: string;
  kind?: string;
  realmId?: string;
  ratingQuestionId?: string;
};
export const HOME_FEED_HISTORY_KEY = 'rezicsHomeFeed';
export const HOME_FEED_HISTORY_CURSOR_LIMIT = 32_768;
export type HomeFeedNavigationDescriptor = {
  version: 1;
  origin: string;
  pathname: string;
  locale: string;
  input: FeedInput;
  frontierUnavailable?: true;
};
export type FeedFailure = 'request' | 'auth' | 'denied' | 'closed' | 'cursor' | 'deadline' | 'unavailable';
export type HomeFeedResult = { state: 'ready'; page: FeedPage } | { state: FeedFailure | 'loading'; code: string };
export const HOME_FEED_LIMIT = 20;

export function incompleteHomeSource(page: FeedPage) {
  const states = Object.values(page.sources);
  if (states.includes('unavailable')) return 'unavailable';
  if (states.includes('preparing')) return 'preparing';
}

function failure(status: number, value: unknown): HomeFeedResult {
  const code =
    value && typeof value === 'object' && 'code' in value && typeof value.code === 'string'
      ? value.code
      : 'dependency_unavailable';
  if (code === 'platform_closed') return { state: 'closed', code };
  if (status === 401) return { state: 'auth', code };
  if (status === 403) return { state: 'denied', code };
  if (status === 404 || status === 410) return { state: 'unavailable', code: 'not_found' };
  if (['invalid_cursor', 'stale_cursor', 'search_restart_required'].includes(code)) return { state: 'cursor', code };
  if (status === 400 || status === 422) return { state: 'request', code };
  return { state: code === 'deadline_exceeded' ? 'deadline' : 'unavailable', code };
}

/** One native read carries ordered rows, owner summaries and the original signed frontier. */
export async function readHomeFeedPage(
  client: KernelClient,
  input: FeedInput = { stream: 'home' },
  authorization?: string,
  signal?: AbortSignal,
  focus?: string,
): Promise<HomeFeedResult> {
  try {
    const { profile: _profile, ...selection } = input;
    const explore = authorization && input.stream === 'home';
    const result = await client.feedItems.get({
      query: {
        ...selection,
        limit: HOME_FEED_LIMIT,
        ...(explore && { mix: 'explore' as const }),
        ...(explore && focus && { focus }),
      },
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status !== 200 || result.error || !result.data) return failure(result.status, result.error?.value);
    const page = result.data;
    // A malformed or incorrectly scoped response must not expose private rows in a public page.
    if (
      !Array.isArray(page.feedItems) ||
      page.feedItems.length > HOME_FEED_LIMIT ||
      (!authorization &&
        (page.viewerPersonalActions !== undefined ||
          Object.hasOwn(page, 'viewerFollows') ||
          page.sources.following !== 'not_requested' ||
          page.sources.continue !== 'not_requested' ||
          page.feedItems.some((item) => {
            if (item.source !== 'discovery') return true;
            const summary = item.summary;
            if ('viewerReaction' in summary && summary.viewerReaction != null) return true;
            // Reject private advice in public reads.
            if ('reactionAdvice' in summary) {
              const advice = summary.reactionAdvice;
              if (advice && typeof advice === 'object' && 'state' in advice && advice.state === 'current') return true;
            }
            if ('subjectReactions' in summary) {
              const projection = summary.subjectReactions;
              if (projection && typeof projection === 'object' && 'viewer' in projection) {
                const viewer = projection.viewer;
                if (viewer && typeof viewer === 'object' && 'state' in viewer && viewer.state === 'available')
                  return true;
              }
            }
            return false;
          })))
    )
      return { state: 'unavailable', code: 'invalid_feed_response' };
    return { state: 'ready', page };
  } catch (error) {
    return {
      state: isPlatformClosedError(error) ? 'closed' : 'unavailable',
      code: isPlatformClosedError(error) ? 'platform_closed' : 'dependency_unavailable',
    };
  }
}

/** Public loader and browser continuation deliberately never inspect a session. */
export function loadPublicHomeFeed(
  client: KernelClient,
  cursor?: string,
  kind?: string,
  signal?: AbortSignal,
  selection: Pick<FeedInput, 'realmId' | 'ratingQuestionId'> = {},
) {
  return readHomeFeedPage(
    client,
    {
      ...selection,
      stream: 'home',
      ...(cursor === undefined ? {} : { cursor }),
      ...(kind === undefined ? {} : { kind }),
    },
    undefined,
    signal,
  );
}

/** Re-read the selected page on return. Continuous reading may span two adjacent responses. */
export type FeedPosition = { before?: FeedInput; after?: boolean; trail?: PageTrail; find?: string; replay?: string };
export type FeedBatch = {
  result: Extract<HomeFeedResult, { state: 'ready' }>;
  input: FeedInput;
};

// One rolling window owns both the rendered cards and their private authority.
export const HOME_FEED_BATCHES = 4;
export type FeedWindow = {
  trail?: PageTrail;
  requestedTrail?: PageTrail;
  /** Revalidate the logical first page against its original boundary, even after it rolls off. */
  replay?: string;
  earlier?: readonly FeedBatch[];
  appending?: true;
  prepending?: true;
  prependFailure?: { state: FeedFailure; code: string };
  refreshing?: FeedBatch;
  retryBatches?: readonly FeedBatch[];
  appendFailure?: { state: FeedFailure; code: string };
  /** Repeated IDs still present after their first occurrence rolled out. */
  omitted?: readonly string[];
  result: HomeFeedResult;
  busy: boolean;
  /** Requested history entry. Only an accepted page can become the applied entry. */
  input: FeedInput;
  applied?: FeedInput;
  background?: true;
  refreshFailure?: { state: 'unavailable' | 'deadline'; code: string };
};

export function homeReplay(result: HomeFeedResult) {
  if (result.state !== 'ready' || !('replay' in result.page)) return;
  const replay = result.page.replay;
  return typeof replay === 'string' && replay.length && replay.length <= HOME_FEED_HISTORY_CURSOR_LIMIT
    ? replay
    : undefined;
}

const loading: HomeFeedResult = { state: 'loading', code: 'loading' };
const head: FeedInput = { stream: 'home' };

function refreshFailure(result: HomeFeedResult): FeedWindow['refreshFailure'] {
  if (
    result.state === 'deadline' ||
    (result.state === 'unavailable' &&
      ['dependency_unavailable', 'overloaded', 'partition_unavailable'].includes(result.code))
  )
    return { state: result.state, code: result.code };
}

/** The native cursor never moves backwards. Revisit only a previously admitted request. */
export function previousFeedPage(window: FeedWindow) {
  const first = window.earlier?.[0]?.input ?? window.input;
  if (!window.trail || !first.cursor) return;
  const trail =
    first === window.input
      ? window.trail
      : advanceFeedTrail(window.trail, window.input.cursor, first.cursor, 'previous');
  const previous = previousPosition({ cursor: first.cursor, trail });
  if (!previous) return;
  const { cursor: _cursor, ...selection } = first;
  return previous.cursor ? { ...selection, cursor: previous.cursor } : selection;
}

/** The route cache is dehydrated. Private reads belong only to this mounted reader and credential epoch. */
export function createHomeFeedWindow(
  initial: HomeFeedResult,
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>,
) {
  const requests = new QueryClient();
  let seed = initial;
  let snapshot: FeedWindow = { result: initial, busy: false, input: head };
  let completion: Promise<void> | undefined;
  let requestedPosition: FeedPosition | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: FeedWindow) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  const replace = (result: HomeFeedResult, input: FeedInput) => {
    requestedPosition = undefined;
    requests.clear();
    publish({ result, busy: false, input });
  };
  const request = (input: FeedInput) =>
    requests
      .fetchQuery({
        queryKey: ['home-feed', input],
        queryFn: ({ signal }) => read(input, signal),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
      })
      .catch((): HomeFeedResult => ({ state: 'unavailable', code: 'dependency_unavailable' }));
  const revisit = async (owner: FeedWindow, input: FeedInput, replay?: string) => {
    if (input.cursor || !replay) return request(input);
    const page = await request({ ...input, cursor: replay });
    if (page.state === 'ready' && !homeReplay(page)) return { ...page, page: { ...page.page, replay } };
    // A first-page replay can expire earlier than its bookmark. Re-read the same live
    // selection once, without ever using a private page or starting an unbounded scan.
    return page.state === 'cursor' && snapshot === owner ? request(input) : page;
  };
  const refused = (result: HomeFeedResult) =>
    result.state !== 'ready' &&
    (result.state === 'auth' || result.state === 'denied' || result.state === 'closed' || result.code === 'not_found');
  // Only the empty first response can be filled without displacing a reading.
  const recoverHead = (before: FeedWindow, result: FeedBatch['result']) => {
    if (
      snapshot !== before ||
      before.busy ||
      before.appending ||
      before.refreshing ||
      before.refreshFailure ||
      before.retryBatches?.length ||
      before.input.cursor ||
      before.applied ||
      before.earlier?.length ||
      before.result.state !== 'ready' ||
      before.result.page.feedItems.length ||
      !incompleteHomeSource(before.result.page) ||
      incompleteHomeSource(result.page)
    )
      return false;
    replace(result, before.input);
    return true;
  };
  return {
    snapshot: () => snapshot,
    recoverHead,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => replace(seed, head),
    keepPage(before: FeedWindow, batch: FeedBatch) {
      if (
        snapshot !== before ||
        before.busy ||
        before.appending ||
        before.refreshing ||
        before.refreshFailure ||
        before.retryBatches?.length ||
        !(before.result === batch.result || before.earlier?.includes(batch))
      )
        return false;
      const trail = before.trail ?? startTrail(before.input.cursor);
      publish({
        ...batch,
        ...(before.replay && { replay: before.replay }),
        busy: false,
        trail:
          before.result === batch.result
            ? trail
            : advanceFeedTrail(trail, before.input.cursor, batch.input.cursor, 'previous'),
      });
      return true;
    },
    append(cursor: string, beforeAutomaticCommit?: () => boolean): Promise<void> {
      const before = snapshot;
      if (before.appending) return completion!;
      if (
        before.busy ||
        before.refreshing ||
        before.retryBatches?.length ||
        before.refreshFailure ||
        before.result.state !== 'ready' ||
        !cursor ||
        before.result.page.next !== cursor
      )
        return Promise.resolve();
      const input = { ...before.input, cursor };
      const batches = [...(before.earlier ?? []), { input: before.input, result: before.result }];
      if (beforeAutomaticCommit && before.appendFailure) return Promise.resolve();
      const pending: FeedWindow = { ...before, appending: true };
      const done = request(input).then((result) => {
        if (snapshot !== pending) return;
        if (result.state !== 'ready') {
          // A refusal retires prior disclosure. Transport failures leave the reading intact.
          if (refused(result)) return replace(result, input);
          publish({
            ...before,
            appendFailure: { state: result.state === 'loading' ? 'unavailable' : result.state, code: result.code },
          });
          return;
        }
        const next = result.page.next;
        const stalled =
          next &&
          (next === cursor ||
            before.trail?.prior.includes(next) ||
            batches.some((batch) => batch.input.cursor === next));
        // Keep the exact response for each batch's admissions. Empty scans need no private facts.
        const populated = batches.filter((batch) => batch.result.page.feedItems.length);
        if (beforeAutomaticCommit && !beforeAutomaticCommit()) return publish(before);
        const earlier = populated.slice(1 - HOME_FEED_BATCHES);
        const replay = before.replay ?? (!before.input.cursor && homeReplay(before.result));
        const retired = new Set(before.omitted);
        if (earlier.length < populated.length)
          for (const item of populated[0]!.result.page.feedItems) retired.add(item.id);
        const omitted = [...earlier, { input, result }].flatMap((batch) =>
          batch.result.page.feedItems.map((item) => item.id).filter((id) => retired.has(id)),
        );
        publish({
          input,
          result,
          busy: false,
          earlier,
          ...(replay && { replay }),
          trail: advanceFeedTrail(before.trail ?? startTrail(before.input.cursor), before.input.cursor, cursor, 'next'),
          ...(omitted.length ? { omitted } : {}),
          ...(stalled ? { appendFailure: { state: 'cursor', code: 'stalled_cursor' } } : {}),
        });
      });
      completion = done;
      publish(pending);
      return done;
    },
    async prepend(beforeAutomaticCommit?: () => boolean) {
      const before = snapshot;
      const input = previousFeedPage(before);
      if (
        !input ||
        before.busy ||
        before.appending ||
        before.refreshing ||
        before.retryBatches?.length ||
        before.refreshFailure ||
        before.result.state !== 'ready' ||
        (beforeAutomaticCommit && before.prependFailure)
      )
        return;
      const pending: FeedWindow = { ...before, appending: true, prepending: true };
      const batches = [...(before.earlier ?? []), { input: before.input, result: before.result }];
      const done = revisit(pending, input, before.replay).then((result) => {
        if (snapshot !== pending) return;
        if (result.state !== 'ready') {
          if (refused(result)) return replace(result, input);
          return publish({
            ...before,
            prependFailure: { state: result.state === 'loading' ? 'unavailable' : result.state, code: result.code },
          });
        }
        if (beforeAutomaticCommit && !beforeAutomaticCommit()) return publish(before);
        const retained = [{ input, result }, ...batches.slice(0, HOME_FEED_BATCHES - 1)];
        const last = retained.pop()!;
        const restored = new Set(result.page.feedItems.map((item) => item.id));
        const omitted = before.omitted?.filter((id) => !restored.has(id));
        const trail = before.trail!;
        const replay = input.cursor ? before.replay : homeReplay(result);
        publish({
          ...last,
          busy: false,
          earlier: retained,
          ...(replay && { replay }),
          trail:
            last.result === before.result
              ? trail
              : advanceFeedTrail(trail, before.input.cursor, last.input.cursor, 'previous'),
          ...(omitted?.length ? { omitted } : {}),
          ...(last.result === before.result && before.appendFailure ? { appendFailure: before.appendFailure } : {}),
        });
      });
      completion = done;
      publish(pending);
      await done;
    },
    async refreshBatch(batch: FeedBatch) {
      // A write can settle while a continuation is in flight. Only the issuing response can refresh its facts.
      while (snapshot.appending || snapshot.refreshing) await completion;
      const before = snapshot;
      if (
        before.busy ||
        before.refreshFailure ||
        !(before.result === batch.result || before.earlier?.some((item) => item.result === batch.result))
      )
        return;
      // Recovering a second source must never re-enable advice from a failed one.
      const retryBatches = (before.retryBatches ?? []).filter((retry) => retry.result !== batch.result);
      const rest = { ...before, retryBatches };
      const pending: FeedWindow = { ...rest, refreshing: batch };
      completion = revisit(pending, batch.input, before.replay ?? homeReplay(batch.result)).then((result) => {
        if (snapshot !== pending) return;
        if (result.state !== 'ready') {
          if (refused(result) || result.state === 'cursor') return replace(result, batch.input);
          publish({ ...rest, retryBatches: [...retryBatches, batch] });
          return;
        }
        if (before.result === batch.result) publish({ ...rest, result });
        else
          publish({
            ...rest,
            earlier: (before.earlier ?? []).map((item) => (item.result === batch.result ? { ...item, result } : item)),
          });
      });
      publish(pending);
      await completion;
    },
    adoptSeed(result: HomeFeedResult, idle = false) {
      seed = result;
      if (hashKey([snapshot.input]) !== hashKey([head])) return false;
      // A public route revalidation can update the next seed. A reader already on this
      // page chooses when to admit newer rows through the same notice as private feeds.
      if (snapshot.result.state === 'ready' && result.state === 'ready') return idle && recoverHead(snapshot, result);
      const failure = refreshFailure(result);
      if (failure && snapshot.result.state === 'ready') {
        if (!snapshot.busy && !snapshot.appending && !snapshot.refreshing)
          publish({ ...snapshot, refreshFailure: failure });
        return false;
      }
      replace(result, head);
      return true;
    },
    retire: (result: HomeFeedResult = loading, input: FeedInput = snapshot.input) => {
      const { cursor: _cursor, ...selection } = input;
      replace(result, selection);
    },
    load(input: FeedInput, background = false, neighbors?: FeedPosition): Promise<void> {
      input = { ...input };
      const queryKey = ['home-feed', input];
      const sameRequest = hashKey(queryKey) === hashKey(['home-feed', snapshot.input]);
      if (snapshot.busy && sameRequest) return completion!;
      // Discard the superseded request, even if its transport ignores the query signal.
      requests.clear();
      if (!neighbors && sameRequest && (snapshot.refreshFailure || snapshot.result.state !== 'ready'))
        neighbors = requestedPosition;
      requestedPosition = neighbors;
      const applied = snapshot.applied ?? snapshot.input;
      const retain =
        snapshot.result.state === 'ready' &&
        applied.realmId === input.realmId &&
        (applied.profile === input.profile || applied.stream === input.stream) &&
        applied.ratingQuestionId === input.ratingQuestionId;
      const trail = neighbors?.trail ?? (sameRequest ? (snapshot.requestedTrail ?? snapshot.trail) : undefined);
      const pending: FeedWindow = {
        ...(retain && snapshot.replay && { replay: snapshot.replay }),
        ...(retain && snapshot.trail ? { trail: snapshot.trail } : {}),
        ...(trail ? { requestedTrail: trail } : {}),
        result: retain ? snapshot.result : loading,
        ...(retain && snapshot.earlier ? { earlier: snapshot.earlier } : {}),
        ...(retain && snapshot.omitted ? { omitted: snapshot.omitted } : {}),
        busy: true,
        input,
        ...(background ? { background: true } : {}),
        ...(sameRequest && snapshot.refreshFailure ? { refreshFailure: snapshot.refreshFailure } : {}),
        ...(retain && hashKey([applied]) !== hashKey([input]) ? { applied } : {}),
      };
      const done = revisit(pending, input, neighbors?.replay).then(async (result) => {
        if (snapshot !== pending) return;
        const failure = refreshFailure(result);
        if (retain && failure) return publish({ ...pending, busy: false, refreshFailure: failure });
        if (result.state !== 'ready') return publish({ result, busy: false, input });
        // The head has no request cursor. A new arrival may have displaced the anchor just
        // past its end. Check at most one adjacent page, never replay the whole stream.
        const replay = !input.cursor ? homeReplay(result) : neighbors?.replay;
        const boundary = replay ? { replay } : {};
        const find = neighbors?.find;
        const displaced = find && !result.page.feedItems.some((item) => positionKey(item.id) === find);
        if (!neighbors || (!neighbors.before && !neighbors.after && !displaced))
          return publish({ result, busy: false, input, ...boundary, ...(trail ? { trail } : {}) });
        // No stored rows or traversal from the head. A refused neighbor retires the whole reading.
        const earlier: FeedBatch[] = [];
        if (neighbors.before) {
          const prior = await revisit(pending, neighbors.before, replay);
          if (snapshot !== pending) return;
          if (refused(prior)) return replace(prior, input);
          if (prior.state === 'ready' && prior.page.feedItems.length)
            earlier.push({ input: neighbors.before, result: prior });
        }
        if ((neighbors.after || displaced) && result.page.next && result.page.next !== input.cursor) {
          const after = { ...input, cursor: result.page.next };
          const following = await request(after);
          if (snapshot !== pending) return;
          if (refused(following)) return replace(following, input);
          if (following.state === 'ready') {
            earlier.push({ input, result });
            return publish({
              result: following,
              ...boundary,
              input: after,
              earlier,
              busy: false,
              trail: advanceFeedTrail(trail ?? startTrail(input.cursor), input.cursor, after.cursor, 'next'),
            });
          }
        }
        publish({ result, input, earlier, ...boundary, busy: false, ...(trail ? { trail } : {}) });
      });
      // Subscribers can synchronously join a pending read.
      completion = done;
      publish(pending);
      return done;
    },
  };
}

/** Session authority, including rotation, selects a fresh private window before rendering any prior rows. */
export function homeFeedViewer(session: { state: string; subject?: string | null; csrfToken: string | null }) {
  return session.state === 'signed-in' && session.subject && session.csrfToken
    ? { subject: session.subject, scope: `${session.subject}:${session.csrfToken}` }
    : null;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isHomePath(pathname: string, locale: string): boolean {
  const prefix = `/${encodeURIComponent(locale)}`;
  return pathname === '/' || pathname === prefix || pathname === `${prefix}/`;
}

function validFeedInput(value: unknown): FeedInput | undefined {
  if (!record(value) || !['home', 'following'].includes(String(value.stream))) return;
  const keys = Object.keys(value);
  if (keys.some((key) => !['stream', 'cursor', 'kind', 'realmId', 'ratingQuestionId', 'profile'].includes(key))) return;
  if (
    value.cursor !== undefined &&
    (typeof value.cursor !== 'string' ||
      value.cursor.length < 1 ||
      value.cursor.length > HOME_FEED_HISTORY_CURSOR_LIMIT)
  )
    return;
  if (
    value.profile !== undefined &&
    (value.stream !== 'home' || typeof value.profile !== 'string' || !/^[0-9a-f]{64}$/.test(value.profile))
  )
    return;
  if (value.kind !== undefined) {
    if (typeof value.kind !== 'string') return;
    try {
      parseDiscoveryFilter({ kind: { in: [value.kind] } });
    } catch {
      return;
    }
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (value.realmId !== undefined && (typeof value.realmId !== 'string' || !uuid.test(value.realmId))) return;
  if (
    value.ratingQuestionId !== undefined &&
    (typeof value.ratingQuestionId !== 'string' || !uuid.test(value.ratingQuestionId))
  )
    return;
  return {
    stream: value.stream as FeedStream,
    ...(typeof value.profile === 'string' ? { profile: value.profile } : {}),
    ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}),
    ...(typeof value.kind === 'string' ? { kind: value.kind } : {}),
    ...(typeof value.realmId === 'string' ? { realmId: value.realmId } : {}),
    ...(typeof value.ratingQuestionId === 'string' ? { ratingQuestionId: value.ratingQuestionId } : {}),
  };
}

/** Store only the current native selection and signed frontier, never rows or URL filters. */
export function homeFeedNavigationDescriptor(
  input: FeedInput,
  location: { origin: string; pathname: string },
  locale: string,
): HomeFeedNavigationDescriptor | undefined {
  if (!isHomePath(location.pathname, locale)) return;
  let origin: string;
  try {
    const parsed = new URL(location.origin);
    if (parsed.origin !== location.origin || !['http:', 'https:'].includes(parsed.protocol)) return;
    origin = parsed.origin;
  } catch {
    return;
  }
  const frontierUnavailable = typeof input.cursor === 'string' && input.cursor.length > HOME_FEED_HISTORY_CURSOR_LIMIT;
  const { cursor: _cursor, ...selection } = input;
  const boundedInput: FeedInput = frontierUnavailable ? selection : input;
  const validated = validFeedInput(boundedInput);
  if (!validated) return;
  return {
    version: 1,
    origin,
    pathname: location.pathname,
    locale,
    input: validated,
    ...(frontierUnavailable ? { frontierUnavailable: true as const } : {}),
  };
}

/** A descriptor is usable only at its original same-origin localized Home entry. */
export function readHomeFeedNavigationDescriptor(
  state: unknown,
  location: { origin: string; pathname: string },
  locale: string,
): HomeFeedNavigationDescriptor | undefined {
  if (!record(state) || !record(state[HOME_FEED_HISTORY_KEY])) return;
  const descriptor = state[HOME_FEED_HISTORY_KEY];
  const descriptorKeys = Object.keys(descriptor).sort().join(',');
  if (
    !['input,locale,origin,pathname,version', 'frontierUnavailable,input,locale,origin,pathname,version'].includes(
      descriptorKeys,
    ) ||
    descriptor.version !== 1 ||
    descriptor.origin !== location.origin ||
    descriptor.pathname !== location.pathname ||
    descriptor.locale !== locale ||
    typeof descriptor.pathname !== 'string' ||
    !isHomePath(descriptor.pathname, locale)
  )
    return;
  if (descriptor.frontierUnavailable !== undefined && descriptor.frontierUnavailable !== true) return;
  const input = validFeedInput(descriptor.input);
  if (!input) return;
  if (descriptor.frontierUnavailable === true && input.cursor !== undefined) return;
  return {
    version: 1,
    origin: location.origin,
    pathname: location.pathname,
    locale,
    input,
    ...(descriptor.frontierUnavailable === true ? { frontierUnavailable: true } : {}),
  };
}

export function homeFeedHistoryState(
  state: unknown,
  descriptor?: HomeFeedNavigationDescriptor,
): Record<string, unknown> {
  const next = record(state) ? { ...state } : {};
  if (descriptor) next[HOME_FEED_HISTORY_KEY] = descriptor;
  else delete next[HOME_FEED_HISTORY_KEY];
  return next;
}

// The router already assigns a fresh key to each history write. Keep the owner of those
// keys in this tab only. A match permits a new native read, never reuse of a page.
const followingEntriesKey = 'rezics.home.following.entries';
const maxFollowingEntries = 100;

export function followingEntryForReader(browser: Window, reader: string | null, remember = false): boolean {
  try {
    const storage = browser.sessionStorage;
    if (!reader) {
      storage.removeItem(followingEntriesKey);
      return false;
    }
    const key = browser.history.state?.__TSR_key;
    const validKey = (value: unknown): value is string =>
      typeof value === 'string' && value.length > 0 && value.length <= 64;
    if (!validKey(key) || reader.length > 256) return false;
    const owner = positionKey(reader);
    const raw = storage.getItem(followingEntriesKey);
    const saved: unknown = raw && raw.length <= 8192 ? JSON.parse(raw) : null;
    const entries: string[] =
      record(saved) &&
      saved.reader === owner &&
      Array.isArray(saved.keys) &&
      saved.keys.length <= maxFollowingEntries &&
      saved.keys.every(validKey)
        ? saved.keys
        : [];
    if (remember) {
      const keys = [...entries.filter((entry) => entry !== key), key].slice(-maxFollowingEntries);
      storage.setItem(followingEntriesKey, JSON.stringify({ reader: owner, keys }));
      return true;
    }
    if (!entries.length) storage.removeItem(followingEntriesKey);
    return entries.includes(key);
  } catch {
    // Storage denial leaves the active view usable, but cannot identify a returning reader.
    return false;
  }
}
