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
  spaceId?: string;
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
  const state: FeedFailure =
    code === 'platform_closed'
      ? 'closed'
      : ['invalid_cursor', 'stale_cursor', 'search_restart_required'].includes(code)
        ? 'cursor'
        : code === 'deadline_exceeded'
          ? 'deadline'
          : status === 401
            ? 'auth'
            : status === 403
              ? 'denied'
              : status === 400 || status === 422
                ? 'request'
                : 'unavailable';
  return { state, code };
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
  selection: Pick<FeedInput, 'spaceId' | 'ratingQuestionId'> = {},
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

export type FeedWindow = { result: HomeFeedResult; busy: boolean; input: FeedInput };
export type HomeFeedPageVisit = {
  key: number;
  input: FeedInput;
  result: Extract<HomeFeedResult, { state: 'ready' }>;
  itemIds: ReadonlySet<string>;
};

type RetainedRequest = { type: 'next' | 'refresh' | 'review'; input: FeedInput; key?: number };
type FeedProgress = FeedWindow & {
  pages: readonly HomeFeedPageVisit[];
  next: string | null;
  autoNext: boolean;
  pending?: RetainedRequest;
  refreshed?: 'added' | 'empty' | undefined;
  problem?: { request: RetainedRequest; failure: Exclude<HomeFeedResult, { state: 'ready' }> };
};

function feedSelection(input: FeedInput) {
  return [input.stream, input.kind ?? null, input.spaceId ?? null, input.ratingQuestionId ?? null];
}

/** The current selection owns the retained page observations and their original native requests. */
export function createHomeFeedWindow(
  initial: HomeFeedResult,
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>,
) {
  let seed = initial;
  let sequence = 0;
  let visited = new Set<string>();
  const pageVisit = (
    input: FeedInput,
    result: HomeFeedPageVisit['result'],
    itemIds = new Set(result.page.feedItems.map((item) => item.id)),
  ): HomeFeedPageVisit => ({ key: ++sequence, input, result, itemIds });
  const replace = (result: HomeFeedResult, input: FeedInput): FeedProgress => {
    visited = new Set(input.cursor ? [input.cursor] : []);
    return {
      result,
      input,
      busy: false,
      pages: result.state === 'ready' ? [pageVisit(input, result)] : [],
      next: result.state === 'ready' && result.page.next !== input.cursor ? result.page.next : null,
      autoNext: true,
    };
  };
  let snapshot = replace(initial, { stream: 'home' });
  let generation = 0;
  let pending: AbortController | undefined;
  let completion: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const selectionListeners = new Set<() => void>();
  let selectionIdentity = JSON.stringify(feedSelection(snapshot.input));
  const emit = () => {
    const nextIdentity = JSON.stringify(feedSelection(snapshot.input));
    if (nextIdentity !== selectionIdentity) {
      selectionIdentity = nextIdentity;
      for (const listener of selectionListeners) listener();
    }
    for (const listener of listeners) listener();
  };
  const settleRetained = (request: RetainedRequest, result: HomeFeedResult): FeedProgress => {
    const { input, type, key } = request;
    const { pending: _pending, problem: _problem, ...settled } = snapshot;
    if (result.state !== 'ready') {
      if (
        ['auth', 'denied', 'closed'].includes(result.state) ||
        (input.ratingQuestionId && ['unavailable', 'cursor'].includes(result.state)) ||
        (input.spaceId && result.state === 'unavailable')
      ) {
        return replace(result, input);
      }
      return { ...settled, busy: false, problem: { request, failure: result } };
    }
    if (type === 'review') {
      const pages = snapshot.pages.map((visit) => (visit.key === key ? { ...visit, result } : visit));
      return { ...settled, pages, busy: false, result };
    }
    const seen = new Set(snapshot.pages.flatMap((visit) => [...visit.itemIds]));
    const additions = new Set(result.page.feedItems.filter((item) => !seen.has(item.id)).map((item) => item.id));
    if (type === 'refresh') {
      // Keep already displayed rows in their original order. A repeat refresh adds no empty window.
      const pages = additions.size > 0 ? [pageVisit(input, result, additions), ...snapshot.pages] : snapshot.pages;
      return { ...settled, pages, busy: false, refreshed: additions.size > 0 ? 'added' : 'empty', autoNext: true };
    }
    if (input.cursor) visited.add(input.cursor);
    const next = result.page.next && !visited.has(result.page.next) ? result.page.next : null;
    return {
      ...settled,
      result,
      busy: false,
      input,
      pages: additions.size > 0 ? [...snapshot.pages, pageVisit(input, result, additions)] : snapshot.pages,
      next,
      autoNext: additions.size > 0,
    };
  };

  function load(input: FeedInput, request?: RetainedRequest): Promise<void> {
    if (
      snapshot.busy &&
      (request ||
        (!snapshot.pending &&
          input.stream === snapshot.input.stream &&
          input.cursor === snapshot.input.cursor &&
          input.kind === snapshot.input.kind &&
          input.spaceId === snapshot.input.spaceId &&
          input.ratingQuestionId === snapshot.input.ratingQuestionId))
    )
      return completion!;
    input = { ...input };
    const current = ++generation;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    let complete!: () => void;
    const done = new Promise<void>((resolve) => {
      complete = resolve;
    });
    completion = done;
    snapshot = request
      ? { ...snapshot, busy: true, pending: request, ...(request.type === 'refresh' ? { refreshed: undefined } : {}) }
      : {
          ...(JSON.stringify(feedSelection(input)) === JSON.stringify(feedSelection(snapshot.input))
            ? snapshot
            : replace({ state: 'loading', code: 'loading' }, input)),
          busy: true,
          input,
        };
    emit();
    void (async () => {
      try {
        let result: HomeFeedResult;
        try {
          result = await read(input, controller.signal);
        } catch {
          result = { state: 'unavailable', code: 'dependency_unavailable' };
        }
        if (generation !== current) return;
        pending = undefined;
        snapshot = request ? settleRetained(request, result) : replace(result, input);
        emit();
      } finally {
        complete();
      }
    })();
    return done;
  }

  return {
    snapshot: () => snapshot,
    onSelectionChange: (listener: () => void) => {
      selectionListeners.add(listener);
      return () => {
        selectionListeners.delete(listener);
      };
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => {
      generation++;
      pending?.abort();
      snapshot = replace(seed, { stream: 'home' });
      emit();
    },
    adoptSeed(result: HomeFeedResult) {
      seed = result;
      const { stream, cursor, kind, spaceId, ratingQuestionId } = snapshot.input;
      if (
        result.state !== 'ready' ||
        stream !== 'home' ||
        cursor !== undefined ||
        kind !== undefined ||
        spaceId !== undefined ||
        ratingQuestionId !== undefined ||
        snapshot.pages.length > 1 ||
        snapshot.busy
      )
        return false;
      generation++;
      pending?.abort();
      pending = undefined;
      snapshot = replace(result, { stream: 'home' });
      emit();
      return true;
    },
    retire: (result: HomeFeedResult = { state: 'loading', code: 'loading' }, input: FeedInput = snapshot.input) => {
      generation++;
      pending?.abort();
      const { cursor: _cursor, ...selection } = input;
      snapshot = replace(result, selection);
      emit();
    },
    load,
    append(cursor: string) {
      if (snapshot.next !== cursor) return;
      const input = { ...snapshot.input, cursor };
      return load(input, { type: 'next', input });
    },
    refresh() {
      const { cursor: _cursor, ...input } = snapshot.input;
      return snapshot.pages.length > 0 ? load(input, { type: 'refresh', input }) : load(input);
    },
    async review(visit: HomeFeedPageVisit) {
      while (snapshot.busy && snapshot.pages.includes(visit)) await completion;
      if (!snapshot.pages.includes(visit)) return;
      return load(visit.input, { type: 'review', input: visit.input, key: visit.key });
    },
    retry() {
      const request = snapshot.problem?.request;
      if (request && request.type === 'review' && !snapshot.pages.some((visit) => visit.key === request.key)) return;
      if (request) return load(request.input, request);
      const visit = snapshot.pages.find((page) => page.input === snapshot.input);
      if (visit) return load(visit.input, { type: 'review', input: visit.input, key: visit.key });
      if (snapshot.pages.length) return load(snapshot.input, { type: 'review', input: snapshot.input });
      return load(snapshot.input);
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
  if (keys.some((key) => !['stream', 'cursor', 'kind', 'spaceId', 'ratingQuestionId'].includes(key))) return;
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
  if (value.spaceId !== undefined && (typeof value.spaceId !== 'string' || !uuid.test(value.spaceId))) return;
  if (
    value.ratingQuestionId !== undefined &&
    (typeof value.ratingQuestionId !== 'string' || !uuid.test(value.ratingQuestionId))
  )
    return;
  return {
    stream: value.stream as FeedStream,
    ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}),
    ...(typeof value.kind === 'string' ? { kind: value.kind } : {}),
    ...(typeof value.spaceId === 'string' ? { spaceId: value.spaceId } : {}),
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
