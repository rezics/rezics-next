import { securityActivityKinds } from '@rezics/auth-contract';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { authPostBounded } from './api';

export type ActivityKind = (typeof securityActivityKinds)[number];
export type SecurityEvent = { kind: ActivityKind; at: string };
export type Activity =
  | {
      kind: 'ready';
      viewer: string;
      accountId: string;
      events: SecurityEvent[];
      revision: string | null;
      unreviewed: boolean;
    }
  | { kind: 'signedOut' | 'denied' | 'unavailable' | 'changed' };
export type ActivitySource = (signal: AbortSignal, viewer?: string) => Promise<Activity>;

const revisionId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function record(value: unknown, size: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size;
}

// Accept the issuer's complete projection only. A missing or unreadable row must not look like an empty history.
function parseActivity(body: unknown): Activity {
  const failure = { kind: 'unavailable' } as const;
  if (!record(body, 5)) return failure;
  const { account_id, viewer, events, revision, unreviewed } = body;
  if (
    typeof viewer !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(viewer) ||
    typeof account_id !== 'string' ||
    !account_id.trim() ||
    account_id.length > 128 ||
    !Array.isArray(events) ||
    events.length > 20 ||
    typeof unreviewed !== 'boolean' ||
    (revision !== null && (typeof revision !== 'string' || !revisionId.test(revision))) ||
    (revision === null) !== (events.length === 0) ||
    (unreviewed && revision === null)
  )
    return failure;
  const rows: SecurityEvent[] = [];
  for (const event of events) {
    if (!record(event, 2)) return failure;
    const kind = securityActivityKinds.find((candidate) => event.kind === candidate);
    const { at } = event;
    if (
      !kind ||
      typeof at !== 'string' ||
      at.length !== 24 ||
      !Number.isFinite(Date.parse(at)) ||
      new Date(at).toISOString() !== at
    )
      return failure;
    const previous = rows.at(-1);
    if (previous && at > previous.at) return failure;
    rows.push({ kind, at });
  }
  return { kind: 'ready', viewer, accountId: account_id, events: rows, revision, unreviewed };
}

export const loadActivity: ActivitySource = async (signal, viewer) => {
  const result = await authPostBounded('/security-activity', viewer ? { viewer } : {}, 4096, signal);
  if (result.ok) return parseActivity(result.body);
  if (result.status === 409) return { kind: 'changed' };
  if (result.status === 401) return { kind: 'signedOut' };
  if (result.status === 403) return { kind: 'denied' };
  return { kind: 'unavailable' };
};

type ReviewResult = 'reviewed' | 'hold' | 'changed' | 'unconfirmed' | 'signedOut' | 'denied';
export type ActivityReview = (accountId: string, revision: string, signal: AbortSignal) => Promise<ReviewResult>;

const reviewActivity: ActivityReview = async (accountId, revision, signal) => {
  const response = await authPostBounded(
    '/security-activity/review',
    { account_id: accountId, revision },
    1024,
    signal,
  );
  if (!response.ok) {
    if (response.status === 401) return 'signedOut';
    if (response.status === 403) return 'denied';
    if (response.retryAfter || response.status === 429) return 'hold';
    if (response.status === 409) return 'changed';
    return 'unconfirmed';
  }
  const { body } = response;
  if (!record(body, 3) || body.account_id !== accountId || body.revision !== revision || body.unreviewed !== false)
    return 'unconfirmed';
  return 'reviewed';
};

type View = Activity | { kind: 'loading' | 'unconfirmed' };
const loading = { kind: 'loading' } as const;

export function useActivity(source: ActivitySource = loadActivity, review: ActivityReview = reviewActivity) {
  const [view, setView] = useState<View>(loading);
  const [uncertain, setUncertain] = useState(false);
  const scope = useRef<Pick<Extract<Activity, { kind: 'ready' }>, 'viewer' | 'accountId'> | null>(null);
  const [pending, setPending] = useState<'read' | 'review' | null>(null);
  const reviewable = useRef<Activity | null>(null);
  const active = useRef<AbortController | null>(null);
  const visible = useRef(false);

  const read = useCallback(
    async (followUp: boolean) => {
      if (!visible.current || active.current) return;
      const controller = new AbortController();
      active.current = controller;
      reviewable.current = null;
      setPending('read');
      const expected = followUp ? scope.current : null;
      if (followUp) setView(loading);
      let result = await source(controller.signal, expected?.viewer).catch((): Activity => ({ kind: 'unavailable' }));
      if (active.current !== controller) return;
      active.current = null;
      if (result.kind === 'ready') {
        if (expected && (result.accountId !== expected.accountId || result.viewer !== expected.viewer)) {
          result = { kind: 'changed' };
        } else {
          scope.current = { viewer: result.viewer, accountId: result.accountId };
        }
      }
      reviewable.current = result.kind === 'ready' && result.unreviewed ? result : null;
      setView(result);
      setPending(null);
    },
    [source],
  );

  async function markReviewed() {
    if (
      !visible.current ||
      active.current ||
      view.kind !== 'ready' ||
      view !== reviewable.current ||
      !view.revision ||
      !view.events.length
    )
      return;

    // Spend this revision once. Only a fresh observation can enable another deliberate review.
    reviewable.current = null;
    const controller = new AbortController();
    active.current = controller;
    setPending('review');
    const result = await review(view.accountId, view.revision, controller.signal).catch(() => 'unconfirmed' as const);
    if (active.current !== controller) return;
    active.current = null;
    setUncertain(result === 'unconfirmed');
    if (result === 'changed' || result === 'unconfirmed') return read(true);
    setView(
      result === 'reviewed' ? { ...view, unreviewed: false } : { kind: result === 'hold' ? 'unconfirmed' : result },
    );
    setPending(null);
  }

  useLayoutEffect(() => {
    function open() {
      visible.current = true;
      setView(loading);
      void read(true);
    }
    function retire() {
      visible.current = false;
      reviewable.current = null;
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      retire();
      flushSync(() => {
        setView(loading);
        setPending(null);
      });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) open();
    }
    open();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      retire();
      scope.current = null;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [read]);

  return {
    view,
    reload: () => {
      setUncertain(false);
      void read(false);
    },
    pending,
    markReviewed,
    uncertain,
  };
}
