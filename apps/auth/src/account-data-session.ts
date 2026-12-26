import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type AccountIdentityResult, type AccountIdentitySource, loadAccountIdentity } from './account-identity';
import { downloadAccountData, requestAccountData, type DataCategory, type DataSource } from './account-data';

type Outcome = { filename: string; finalPart: number | null } | 'failed' | 'blocked' | 'expired' | 'limited';
type Part = { cursor: string; number: number; expires: number };
type Ready = Extract<AccountIdentityResult, { kind: 'ready' }> & {
  pending: DataCategory | null;
  next: Part | null;
  outcomes: Partial<Record<DataCategory, Outcome>>;
};
type Page = Ready | { kind: 'loading' | 'signed-out' | 'denied' | 'unavailable' | 'changed' };
const loading: Page = { kind: 'loading' };

export type AccountDataPorts = {
  identity?: AccountIdentitySource;
  request?: DataSource;
  download?: typeof downloadAccountData;
};

export function useAccountData({
  identity = loadAccountIdentity,
  request = requestAccountData,
  download = downloadAccountData,
}: AccountDataPorts) {
  const [page, setPage] = useState<Page>(loading);
  const [interrupted, setInterrupted] = useState(false);
  const current = useRef<Page>(loading);
  const active = useRef<AbortController | null>(null);

  const show = useCallback((next: Page) => {
    current.current = next;
    setPage(next);
  }, []);

  const identify = useCallback(
    (signal: AbortSignal) => identity(signal).catch((): AccountIdentityResult => ({ kind: 'unavailable' })),
    [identity],
  );

  const refresh = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    show(loading);
    const result = await identify(controller.signal);
    if (active.current !== controller) return;
    active.current = null;
    show(result.kind === 'ready' ? { ...result, pending: null, next: null, outcomes: {} } : result);
  }, [identify, show]);

  useLayoutEffect(() => {
    function retire() {
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      const before = current.current;
      retire();
      flushSync(() => {
        setInterrupted(before.kind === 'ready' && !!before.pending);
        show(loading);
      });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void refresh();
    }
    void refresh();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      retire();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [refresh, show]);

  // Revisiting this tab can reveal a sign-out or account switch without a navigation.
  // A download already in progress has its own mandatory handoff check.
  useLayoutEffect(() => {
    if (page.kind !== 'ready' || page.pending) return;
    let check: AbortController | undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || check || current.current !== page) return;
      const controller = new AbortController();
      check = controller;
      void identify(controller.signal).then((viewer) => {
        check = undefined;
        if (controller.signal.aborted || current.current !== page) return;
        if (viewer.kind !== 'ready') show(viewer);
        else if (viewer.accountId !== page.accountId) show({ kind: 'changed' });
        else if (viewer.email !== page.email) show({ ...page, email: viewer.email });
      });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      check?.abort();
    };
  }, [identify, page, show]);

  const expire = useCallback(
    (before: Ready) => {
      if (current.current === before)
        show({ ...before, next: null, outcomes: { ...before.outcomes, connections: 'expired' } });
    },
    [show],
  );

  useLayoutEffect(() => {
    if (page.kind !== 'ready' || !page.next || page.pending) return;
    const timer = setTimeout(() => expire(page), Math.max(0, page.next.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [expire, page]);

  async function save(category: DataCategory, restart = false) {
    if (page !== current.current || page.kind !== 'ready' || page.pending || active.current) return;
    const part = category === 'connections' && !restart ? page.next : null;
    const started = Date.now();
    if (part && started >= part.expires) return expire(page);
    const controller = new AbortController();
    active.current = controller;
    setInterrupted(false);
    const before = restart && category === 'connections' ? { ...page, next: null } : page;
    const pending = { ...before, pending: category };
    show(pending);
    const result = await request(
      {
        account_id: page.accountId,
        category,
        ...(part ? { cursor: part.cursor } : {}),
      },
      controller.signal,
    ).catch(() => ({ kind: 'failed' }) as const);
    if (active.current !== controller) return;
    const finish = (outcome: Outcome, next = before.next) => {
      if (current.current === pending) show({ ...before, next, outcomes: { ...before.outcomes, [category]: outcome } });
    };

    if (result.kind !== 'ready') {
      active.current = null;
      if (result.kind === 'signed-out' || result.kind === 'denied' || result.kind === 'changed')
        show({ kind: result.kind });
      else finish(result.kind, result.kind === 'expired' ? null : before.next);
      return;
    }

    // A second tab may have switched accounts while this file was being prepared.
    const viewer = await identify(controller.signal);
    if (active.current !== controller) return;
    active.current = null;
    if (viewer.kind !== 'ready') return show(viewer);
    if (viewer.accountId !== page.accountId) return show({ kind: 'changed' });

    const number = part?.number ?? 1;
    const suffix = category === 'connections' ? '-' + number : '';
    const filename = `rezics-auth-${category}${suffix}.json`;
    try {
      if (!download(result.json, filename)) return finish('blocked');
    } catch {
      return finish('blocked');
    }
    // A series ends only when a requested continuation returns no next part.
    const next = result.next ? { cursor: result.next, number: number + 1, expires: started + 900_000 } : null;
    finish({ filename, finalPart: part && !next ? number : null }, category === 'connections' ? next : page.next);
  }

  return { page, interrupted, refresh, save };
}
