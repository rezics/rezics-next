import { securityActivityKinds } from '@rezics/auth-contract';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { authPostBounded } from './api';

export type ActivityKind = (typeof securityActivityKinds)[number];
export type SecurityEvent = { kind: ActivityKind; at: string };
export type Activity =
  | { kind: 'ready'; accountId: string; events: SecurityEvent[] }
  | { kind: 'signedOut' | 'denied' | 'unavailable' };
export type ActivitySource = (signal: AbortSignal) => Promise<Activity>;

function pair(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 2;
}

// Accept the issuer's complete projection only. A missing or unreadable row must not look like an empty history.
function parseActivity(body: unknown): Activity {
  const failure = { kind: 'unavailable' } as const;
  if (!pair(body)) return failure;
  const { account_id, events } = body;
  if (
    typeof account_id !== 'string' ||
    !account_id.trim() ||
    account_id.length > 128 ||
    !Array.isArray(events) ||
    events.length > 20
  )
    return failure;
  const rows: SecurityEvent[] = [];
  for (const event of events) {
    if (!pair(event)) return failure;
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
  return { kind: 'ready', accountId: account_id, events: rows };
}

export const loadActivity: ActivitySource = async (signal) => {
  const result = await authPostBounded('/security-activity', {}, 4096, signal);
  if (result.ok) return parseActivity(result.body);
  if (result.status === 401) return { kind: 'signedOut' };
  if (result.status === 403) return { kind: 'denied' };
  return { kind: 'unavailable' };
};

type View = Activity | { kind: 'loading' };
const loading = { kind: 'loading' } as const;

export function useActivity(source: ActivitySource = loadActivity) {
  const [view, setView] = useState<View>(loading);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const visible = useRef(false);

  const reload = useCallback(async () => {
    if (!visible.current || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    const result = await source(controller.signal).catch((): Activity => ({ kind: 'unavailable' }));
    if (active.current !== controller) return;
    active.current = null;
    setView(result);
    setPending(false);
  }, [source]);

  useLayoutEffect(() => {
    function open() {
      visible.current = true;
      setView(loading);
      void reload();
    }
    function retire() {
      visible.current = false;
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      retire();
      flushSync(() => {
        setView(loading);
        setPending(false);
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
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [reload]);

  return { view, reload, pending };
}
