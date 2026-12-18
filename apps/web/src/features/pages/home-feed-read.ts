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
): Promise<HomeFeedResult> {
  try {
    const result = await client.feedItems.get({
      query: { ...input, limit: HOME_FEED_LIMIT },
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

export type FeedWindow = {
  result: HomeFeedResult;
  busy: boolean;
  /** Requested history entry. Only an accepted page can become the applied entry. */
  input: FeedInput;
  applied?: FeedInput;
  background?: true;
  refreshFailure?: { state: 'unavailable' | 'deadline'; code: string };
};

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

/** The route cache is dehydrated. Private reads belong only to this mounted reader and credential epoch. */
export function createHomeFeedWindow(
  initial: HomeFeedResult,
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>,
) {
  const requests = new QueryClient();
  let seed = initial;
  let snapshot: FeedWindow = { result: initial, busy: false, input: head };
  let completion: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: FeedWindow) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  const replace = (result: HomeFeedResult, input: FeedInput) => {
    requests.clear();
    publish({ result, busy: false, input });
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => replace(seed, head),
    adoptSeed(result: HomeFeedResult) {
      seed = result;
      if (hashKey([snapshot.input]) !== hashKey([head])) return false;
      const failure = refreshFailure(result);
      if (failure && snapshot.result.state === 'ready') {
        if (!snapshot.busy) publish({ ...snapshot, refreshFailure: failure });
        return false;
      }
      replace(result, head);
      return true;
    },
    retire: (result: HomeFeedResult = loading, input: FeedInput = snapshot.input) => {
      const { cursor: _cursor, ...selection } = input;
      replace(result, selection);
    },
    load(input: FeedInput, background = false): Promise<void> {
      input = { ...input };
      const queryKey = ['home-feed', input];
      const sameRequest = hashKey(queryKey) === hashKey(['home-feed', snapshot.input]);
      if (snapshot.busy && sameRequest) return completion!;
      // Discard the superseded request, even if its transport ignores the query signal.
      requests.clear();
      const applied = snapshot.applied ?? snapshot.input;
      const retain =
        snapshot.result.state === 'ready' &&
        applied.realmId === input.realmId &&
        applied.ratingQuestionId === input.ratingQuestionId;
      const pending: FeedWindow = {
        result: retain ? snapshot.result : loading,
        busy: true,
        input,
        ...(background ? { background: true } : {}),
        ...(sameRequest && snapshot.refreshFailure ? { refreshFailure: snapshot.refreshFailure } : {}),
        ...(retain && hashKey([applied]) !== hashKey([input]) ? { applied } : {}),
      };
      const done = requests
        .fetchQuery({
          queryKey,
          queryFn: ({ signal }) => read(input, signal),
          networkMode: 'always',
          retry: false,
          gcTime: 0,
        })
        .catch((): HomeFeedResult => ({ state: 'unavailable', code: 'dependency_unavailable' }))
        .then((result) => {
          if (snapshot !== pending) return;
          const failure = refreshFailure(result);
          publish(
            retain && failure ? { ...pending, busy: false, refreshFailure: failure } : { result, busy: false, input },
          );
        });
      // Subscribers can synchronously join the pending Next request.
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
  if (keys.some((key) => !['stream', 'cursor', 'kind', 'realmId', 'ratingQuestionId'].includes(key))) return;
  if (
    value.cursor !== undefined &&
    (typeof value.cursor !== 'string' ||
      value.cursor.length < 1 ||
      value.cursor.length > HOME_FEED_HISTORY_CURSOR_LIMIT)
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
    const raw = storage.getItem(followingEntriesKey);
    const saved: unknown = raw && raw.length <= 8192 ? JSON.parse(raw) : null;
    const entries: string[] =
      record(saved) &&
      saved.reader === reader &&
      Array.isArray(saved.keys) &&
      saved.keys.length <= maxFollowingEntries &&
      saved.keys.every(validKey)
        ? saved.keys
        : [];
    if (remember) {
      const keys = [...entries.filter((entry) => entry !== key), key].slice(-maxFollowingEntries);
      storage.setItem(followingEntriesKey, JSON.stringify({ reader, keys }));
      return true;
    }
    if (!entries.length) storage.removeItem(followingEntriesKey);
    return entries.includes(key);
  } catch {
    // Storage denial leaves the active view usable, but cannot identify a returning reader.
    return false;
  }
}
