import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import { rememberCursor, seenCursor, type CursorHistory } from '../visited-pages';
import type { SearchWindowNavigation } from './use-search-window';

const retained = 3;
type Direction = 'before' | 'after';
type Cursor = string | undefined;
export type WindowReport = {
  kind: 'ready' | 'retry' | 'blocked';
  ids: readonly string[];
  next?: string | null | undefined;
  checkpoint?: string | undefined;
  retry?: string | null | undefined;
};
export type SearchBatch<Page> = { page: Page; cursor: Cursor; report: WindowReport };
type Move = { target: Cursor; direction: Direction };
type Scan = {
  owner: object;
  move: Move;
  receipt: unknown;
  guard?: (() => boolean) | undefined;
  trigger?: HTMLElement | undefined;
  seen?: CursorHistory | undefined;
  preparing?: CursorHistory | undefined;
};
type Failure<Page> = Move & { page?: Page; blocked?: boolean; repeated?: boolean };
type Reading<Page> = {
  owner: object;
  pages: SearchBatch<Page>[];
  failure?: Failure<Page> | undefined;
  seen?: CursorHistory | undefined;
  preparing?: CursorHistory | undefined;
  sparse?: boolean | undefined;
  next?: string | null | undefined;
  restoring?: boolean;
};
type Focus = { trigger: HTMLElement; ids: readonly string[]; direction: Direction };

function sameKeys<Page>(batch: SearchBatch<Page>, others: SearchBatch<Page>[]) {
  const ids = new Set(others.flatMap((other) => other.report.ids));
  return batch.report.ids.some((id) => ids.has(id));
}

/** One cancellable read per approach. Only a successful read may change the visible window or its addresses. */
export function useContinuousSearch<Page>({
  visit,
  source,
  describe,
  enabled,
  fill = true,
}: {
  visit: SearchWindowNavigation<Page> | undefined;
  source: Page | undefined;
  describe: (page: Page) => WindowReport;
  enabled: boolean;
  fill?: boolean;
}) {
  const head = useRef<HTMLAnchorElement>(null);
  const tail = useRef<HTMLAnchorElement>(null);
  const fallback = useRef<HTMLElement>(null);
  const region = visit?.regionRef ?? fallback;
  const reader = visit?.readWindow;
  const active = Boolean(enabled && visit?.authoritative);
  const owner = useMemo(() => ({}), [visit?.request, visit?.entry, reader?.root]);
  const [reading, setReading] = useState<Reading<Page>>();
  const [progress, setProgress] = useState<Scan>();
  const [pending, setPending] = useState<Move>();
  const inflight = useRef<AbortController | undefined>(undefined);
  const focus = useRef<Focus | undefined>(undefined);
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const initial = source ? { page: source, cursor: visit?.cursor, report: describe(source) } : undefined;
  const state = reading?.owner === owner && (active || reading.failure?.blocked) ? reading : undefined;
  const pages = state
    ? state.pages.map((batch) => (initial && batch.cursor === initial.cursor ? initial : batch))
    : initial && initial.report.kind === 'ready'
      ? [initial]
      : [];
  const first = pages[0];
  const last = pages.at(-1);
  const previous = first && visit?.previous(first.cursor);
  const failure = state?.failure;
  const offered = state?.next !== undefined ? state.next : last?.report.next;
  const sparse = state?.sparse ?? Boolean(last && !last.report.ids.length && offered);
  const seen = state?.seen ?? (last?.cursor ? rememberCursor(undefined, last.cursor) : undefined);
  const repeated = Boolean(offered && (!visit?.nextAllowed(offered, last?.cursor) || seenCursor(seen, offered)));
  const next = repeated || failure ? undefined : offered;
  // Preserve the original scroll boundary and eviction guard across empty replies.
  // No intermediate page, address or focus movement is committed.
  const scan: Scan | undefined =
    !active || !reader
      ? undefined
      : progress?.owner === owner
        ? progress
        : sparse && next
          ? { owner, move: { direction: 'after', target: next }, receipt: next, seen }
          : undefined;
  const busy = !!pending || !!visit?.busy || !!state?.restoring;
  const cancel = () => {
    inflight.current?.abort();
    inflight.current = undefined;
    focus.current = undefined;
  };
  useLayoutEffect(() => {
    setPending(undefined);
    setProgress(undefined);
    const unsubscribe = visit?.router?.subscribe('onBeforeNavigate', cancel);
    return () => {
      unsubscribe?.();
      cancel();
    };
  }, [owner, visit?.router]);

  useLayoutEffect(() => {
    if (active || state?.failure?.blocked) return;
    cancel();
    setPending(undefined);
    setReading(undefined);
    setProgress(undefined);
  }, [owner, active]);

  // Native continuations are opaque and freshly issued. To join two independently
  // read batches, follow at most one replacement address and compare the entire
  // ordered successor. Never use a token's spelling as proof that the order changed.
  async function adjacent(left: SearchBatch<Page>, right: SearchBatch<Page>, signal: AbortSignal) {
    const token = left.report.next;
    if (!reader || !visit || !token || !right.cursor || token === left.cursor || signal.aborted) return false;
    if (token === right.cursor) return true;
    if (!visit.nextAllowed(token, left.cursor) || pages.some((batch) => batch.cursor === token)) return false;
    const page = await reader.read(token, signal);
    if (signal.aborted || !visit.current() || ownerRef.current !== owner) return false;
    const report = describe(page);
    if (report.kind === 'blocked') {
      reader.accept?.(page);
      return false;
    }
    if (report.kind === 'retry') throw new Error('The neighboring Search batch is not ready');
    return (
      report.checkpoint === right.report.checkpoint &&
      !!report.next === !!right.report.next &&
      report.ids.length === right.report.ids.length &&
      report.ids.every((id, index) => id === right.report.ids[index])
    );
  }

  function move(intent: Move, guard?: () => boolean, trigger?: HTMLElement) {
    if (!active || !reader || !visit?.current() || inflight.current || busy) return;
    const replacing = !!scan && intent !== scan.move;
    if (replacing && (!trigger || intent.direction === scan.move.direction)) return;
    if (replacing) setProgress(undefined);
    const history = replacing ? seen : (scan?.seen ?? seen);
    const { direction, target } = intent;
    const backwards = direction === 'before';
    const controller = new AbortController();
    inflight.current = controller;
    setPending(intent);
    const current = () => !controller.signal.aborted && ownerRef.current === owner && visit.current();
    const finish = (change: Partial<Reading<Page>>, ids: readonly string[] = []) => {
      setProgress(undefined);
      if (trigger) focus.current = { trigger, ids, direction };
      setReading({ ...state, owner, pages, seen: history, failure: undefined, ...change });
    };
    void (async () => {
      try {
        const page = await reader.read(target, controller.signal);
        if (!current()) return;
        const report = describe(page);
        if (report.kind === 'blocked') {
          // A denial or expired snapshot withdraws prior rows, including their commands.
          finish({ pages: [], failure: { ...intent, blocked: true, page } });
          reader.accept?.(page);
          return;
        }
        if (report.kind === 'retry') {
          const retry = report.retry ?? target;
          const prior = replacing ? undefined : (scan?.preparing ?? state?.preparing);
          const preparing = target ? rememberCursor(prior, target) : prior;
          if (retry && retry !== target && (!visit.nextAllowed(retry, last?.cursor) || seenCursor(preparing, retry))) {
            finish({ failure: { ...intent, repeated: true } });
            return;
          }
          if (report.retry) {
            setProgress({
              owner,
              move: { direction, target: report.retry },
              receipt: page,
              guard,
              trigger,
              seen: history,
              preparing,
            });
          } else finish({ preparing, failure: { ...intent, page, target: retry } });
          return;
        }
        if (!backwards && guard && !guard()) return setProgress(undefined);
        const batch = { page, cursor: target, report };
        if (report.checkpoint && first?.report.checkpoint && report.checkpoint !== first.report.checkpoint) {
          // The producer moved to a fresh snapshot. Keep only that response and retire the old focus intent.
          setProgress(undefined);
          visit.replace(target, report.checkpoint);
          setReading({ owner, pages: [batch] });
          return;
        }
        const joined =
          !sameKeys(batch, pages) && (!backwards || (first && (await adjacent(batch, first, controller.signal))));
        if (!current()) return;
        if (backwards && guard && !guard()) return setProgress(undefined);
        if (!joined) {
          finish({ failure: { ...intent, repeated: true } });
          return;
        }
        const advanced = target && !backwards ? rememberCursor(history, target) : history;
        if (!report.ids.length) {
          if (!backwards && report.next) {
            if (!visit.nextAllowed(report.next, last?.cursor) || seenCursor(advanced, report.next))
              finish({ failure: { ...intent, repeated: true } });
            else
              setProgress({
                owner,
                move: { direction, target: report.next },
                receipt: report.next,
                guard,
                trigger,
                seen: advanced,
              });
            return;
          }
          if (pages.some(({ report }) => report.ids.length)) {
            finish({ next: report.next ?? null, sparse: !!report.next, seen: advanced });
          } else {
            finish({ pages: [batch], next: report.next ?? null, sparse: !!report.next, seen: advanced });
            reader.accept?.(page);
          }
          return;
        }
        const kept = pages.filter((row) => row.report.ids.length > 0);
        const updated = backwards ? [batch, ...kept].slice(0, retained) : [...kept, batch].slice(-retained);
        if (!backwards) visit.admit(target, last?.cursor);
        finish(
          {
            pages: updated,
            preparing: undefined,
            next: undefined,
            sparse: false,
            seen: backwards ? undefined : advanced,
          },
          report.ids,
        );
        reader.accept?.(page);
      } catch {
        if (current()) finish({ failure: intent });
      } finally {
        if (inflight.current === controller) {
          inflight.current = undefined;
          setPending(undefined);
        }
      }
    })();
  }
  const automatic = active && !!reader && !failure && !sparse && !!last?.report.ids.length;
  useContinuousList({
    region,
    edge: tail,
    enabled: automatic,
    next,
    rowAttribute: 'data-search-hit',
    retiringKeys: pages.length === retained ? first?.report.ids : undefined,
    onNext: (target, guard) => move({ target, direction: 'after' }, guard),
    previous: {
      edge: head,
      enabled: automatic && !!previous,
      retiringKeys: pages.length === retained ? last?.report.ids : undefined,
      onPrevious: (guard) => move({ target: previous?.cursor ?? undefined, direction: 'before' }, guard),
    },
  });

  // A manual activation hands focus to the first newly admitted row only if the reader stayed put.
  useLayoutEffect(() => {
    const action = focus.current;
    if (!action || busy || (!active && !failure?.blocked)) return;
    focus.current = undefined;
    const doc = action.trigger.ownerDocument;
    if (doc.activeElement !== action.trigger && doc.activeElement !== doc.body) return;
    const ids = new Set(action.ids);
    const added = [...(region.current?.querySelectorAll<HTMLElement>('[data-search-hit]') ?? [])].find((row) =>
      ids.has(row.dataset.searchHit!),
    );
    const target =
      added?.querySelector<HTMLElement>('a[data-slot="list-row-link"]') ??
      added ??
      region.current?.querySelector<HTMLElement>(
        '[data-search-recovery] button:not(:disabled), [data-search-recovery] a[href]',
      ) ??
      (action.direction === 'before' ? head.current : tail.current) ??
      region.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [busy, active, state]);

  // A boundary can straddle the viewport. Re-read only the neighboring batches that were visible
  // when this result opened, never every cursor between the beginning and the clicked row.
  useLayoutEffect(() => {
    if (busy) return;
    const restore = visit?.restore;
    if (!active || !reader || !restore || state || !initial?.report.ids.length) {
      visit?.settleResult();
      return;
    }
    const controller = new AbortController();
    inflight.current = controller;
    setReading({ owner, pages, restoring: true });
    async function neighbor(cursor: string | null | undefined, before: boolean) {
      if (cursor === undefined || !reader || !initial) return;
      if (!before && !initial.report.next) return;
      const page = await reader.read(cursor ?? undefined, controller.signal);
      const report = describe(page);
      if (report.kind === 'blocked') {
        if (!controller.signal.aborted && visit?.current()) reader.accept?.(page);
        return;
      }
      if (report.kind !== 'ready' || !report.ids.length || report.checkpoint !== initial.report.checkpoint) return;
      const batch = { cursor: cursor ?? undefined, page, report };
      if (sameKeys(batch, pages) || controller.signal.aborted) return;
      const joined = before
        ? await adjacent(batch, initial, controller.signal)
        : await adjacent(initial, batch, controller.signal);
      return joined ? batch : undefined;
    }
    void Promise.all([
      neighbor(restore.before, true).catch(() => undefined),
      neighbor(restore.after, false).catch(() => undefined),
    ]).then(([before, after]) => {
      if (controller.signal.aborted || !visit?.current() || ownerRef.current !== owner) return;
      inflight.current = undefined;
      const overlap = before && after && sameKeys(before, [after]);
      setReading({
        owner,
        pages: overlap ? pages : [...(before ? [before] : []), ...pages, ...(after ? [after] : [])],
      });
    });
  }, [owner, visit?.ready, visit?.restore, busy, state, active, source]);

  // If the document cannot scroll, allow at most one initial fill. Subsequent steps require
  // movement or the ordinary link. A short/sparse stream can never start an idle fetch loop.
  const filled = useRef<object | undefined>(undefined);
  const [short, setShort] = useState(false);
  useEffect(() => {
    const doc = region.current?.ownerDocument;
    if (!doc || !automatic || !next) return;
    const root = doc.documentElement;
    const check = () => {
      const control = tail.current;
      const extra = control && control.offsetHeight > 1 ? control.offsetHeight : 0;
      const fits = root.clientHeight > 0 && root.scrollHeight - extra <= root.clientHeight;
      setShort(fits);
      if (
        !fits ||
        !fill ||
        state ||
        busy ||
        filled.current === owner ||
        doc.hidden ||
        visit?.restore ||
        doc.activeElement?.closest('input, textarea, [role="menu"], [role="dialog"], [contenteditable="true"]') ||
        doc.activeElement === tail.current ||
        region.current?.closest('[inert]')
      )
        return;
      filled.current = owner;
      move({ target: next, direction: 'after' });
    };
    check();
    const observer = doc.defaultView?.ResizeObserver ? new doc.defaultView.ResizeObserver(check) : undefined;
    observer?.observe(doc.body);
    return () => observer?.disconnect();
  }, [owner, next, automatic, busy, state, fill]);

  return {
    pages,
    next,
    previous,
    pending,
    busy,
    sparse,
    scan,
    advance() {
      if (!scan) return;
      if (scan.guard && !scan.guard()) return setProgress(undefined);
      move(scan.move, scan.guard, scan.trigger);
    },
    failure,
    repeated: repeated || !!failure?.repeated,
    head,
    tail,
    reveal: short || sparse || !reader,
    move,
    retry(trigger?: HTMLElement) {
      if (failure) move(failure, undefined, trigger);
    },
  };
}
export type SearchReading<Page> = ReturnType<typeof useContinuousSearch<Page>>;
