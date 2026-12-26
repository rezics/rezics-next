import { Button } from '@rezics/ui/shadcn/button';
import { ArrowUp, RefreshCw, Undo2, X } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { firstPosition, type Position } from './reading';
import { positionKey } from './position-key';
import { priorPlaces, readFeedVisit, readingEntry, writeFeedVisit, type FeedPlace } from './reading-place';

export { savedFeedPosition } from './reading-place';

type Group = { position: FeedPlace; ids: readonly string[] };
type Options = {
  scope: string | undefined;
  persist?: boolean;
  root: RefObject<HTMLElement | null>;
  rowAttribute: `data-${string}`;
  position: Position;
  ids: readonly string[];
  headIds?: readonly string[] | undefined;
  groups?: readonly Group[];
  order?: FeedPlace['order'];
  onOrder?: (order: NonNullable<FeedPlace['order']>) => void;
  ready: boolean;
  busy: boolean;
  paused?: boolean;
  denied?: boolean;
  returning?: boolean;
  readHead: (signal: AbortSignal, unseen: boolean) => Promise<readonly string[] | 'denied' | 'unchanged' | undefined>;
  onRefused?: () => void;
  move: (position: FeedPlace, latest: boolean) => boolean | void;
};

const interval = 60_000;

// Position is an address only. Every reload, explicit return and new-content click goes through the
// owning reader again, including its current session, filters, admission and cursor validation.
export function useFeedContinuity({
  scope,
  persist = true,
  root,
  position,
  ids,
  headIds,
  rowAttribute,
  groups,
  order,
  onOrder,
  ready,
  busy,
  paused,
  denied,
  returning,
  readHead,
  onRefused,
  move,
}: Options) {
  const visit = useMemo(() => {
    const saved = persist ? readFeedVisit(scope) : undefined;
    const same = saved && saved.entry === readingEntry();
    return {
      previous: saved && !same ? priorPlaces(saved.current, saved.previous) : (saved?.previous ?? []),
      pending: same && !returning ? saved.current : undefined,
      last: same ? saved.current : undefined,
      moving: false,
      latest: false,
      baseline: undefined as Set<string> | undefined,
      observed: undefined as string | undefined,
      checked: Date.now(),
      delay: interval,
      announced: false,
      inline: false,
      offered: undefined as Set<string> | undefined,
      missing: false,
    };
  }, [scope, persist]);
  const [, update] = useState(0);
  const redraw = () => update((i) => i + 1);
  const batches = groups ?? [{ position, ids }];
  const rows = () => Array.from(root.current?.querySelectorAll<HTMLElement>(`[${rowAttribute}]`) ?? []);
  function capture(): FeedPlace {
    const list = rows();
    const active = document.activeElement?.closest<HTMLElement>(`[${rowAttribute}]`);
    const visible = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < window.innerHeight;
    };
    const row =
      active && list.includes(active) && visible(active)
        ? active
        : (list.find((element) => element.getBoundingClientRect().bottom > window.innerHeight * 0.2) ?? list.at(-1));
    const id = row?.getAttribute(rowAttribute);
    const index = id ? batches.findIndex((batch) => batch.ids.includes(id)) : -1;
    const batch = batches[index];
    const { cursor, trail, replay }: FeedPlace = batch?.position ?? position;
    const at = { cursor, trail, ...(replay && { replay }), ...(!cursor && !window.scrollY && { start: true }) };
    if (!row || !id || !batch || !visible(row)) return { ...at, ...(order && { order }) };
    const inBatch = list.filter((element) => batch.ids.includes(element.getAttribute(rowAttribute)!));
    return {
      ...at,
      anchor: { key: positionKey(id), top: row.getBoundingClientRect().top },
      ...(order && { order }),
      ...(index > 0 && inBatch[0]!.getBoundingClientRect().top > 0 && { before: true }),
      ...(index + 1 < batches.length &&
        inBatch.at(-1)!.getBoundingClientRect().bottom < window.innerHeight && { after: true }),
    };
  }
  function save(current: FeedPlace) {
    if (!scope || !persist) return;
    writeFeedVisit(scope, { entry: readingEntry(), current, previous: visit.previous });
  }
  const remember = useEffectEvent(() => {
    if (scope && ready && !busy && !denied && !visit.pending && !visit.moving) {
      const current = capture();
      if (window.scrollY > 0 || !visit.last || !batches.some((batch) => batch.position.cursor === visit.last?.cursor))
        visit.last = current;
      save(current);
    }
  });
  useEffect(() => {
    if (!scope) return;
    let timer: number | undefined;
    function schedule() {
      if (visit.announced && !visit.inline && window.scrollY === 0) {
        visit.inline = true;
        redraw();
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(remember, 150);
    }
    function leaving() {
      if (document.hidden) remember();
    }
    function opening(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest('a[href]')) remember();
    }
    function returning(event: PageTransitionEvent) {
      if (event.persisted && persist) visit.pending = readFeedVisit(scope)?.current;
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('pagehide', remember);
    window.addEventListener('pageshow', returning);
    window.addEventListener('click', opening, true);
    document.addEventListener('visibilitychange', leaving);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('pagehide', remember);
      window.removeEventListener('pageshow', returning);
      window.removeEventListener('click', opening, true);
      document.removeEventListener('visibilitychange', leaving);
    };
  }, [scope, persist]);
  useLayoutEffect(() => {
    if (!scope || denied) {
      if (scope && denied) {
        visit.previous = [];
        visit.pending = visit.last = undefined;
        visit.moving = visit.announced = false;
        visit.baseline = undefined;
        if (persist) writeFeedVisit(scope);
      }
      return;
    }
    if (busy && (visit.pending || visit.moving)) {
      const cancel = () => {
        visit.pending = undefined;
        visit.moving = false;
      };
      const events = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
      for (const name of events) window.addEventListener(name, cancel, { passive: true });
      return () => {
        for (const name of events) window.removeEventListener(name, cancel);
      };
    }
  });
  useLayoutEffect(() => {
    if (!scope || !ready || busy || denied) return;
    const first = batches[0];
    if (first && !first.position.cursor) {
      // An existing item that becomes eligible after a new sort or a rule edit is not an arrival.
      const known = headIds ?? first.ids;
      const key = JSON.stringify([...known].sort());
      if (visit.observed !== key) {
        visit.observed = key;
        visit.baseline = new Set(known);
      }
    }
    const pending = visit.pending;
    if (pending) {
      if (!batches.some((batch) => batch.position.cursor === pending.cursor)) {
        // A restart after an expired cursor admitted a different page.
        visit.pending = undefined;
        visit.moving = false;
        return;
      }
      if (onOrder && pending.order && order !== pending.order) {
        onOrder(pending.order);
        return;
      }
      if (visit.moving && !visit.latest && visit.previous[0] === pending) {
        // Consume only an admitted return. Settle the notice height before measuring the row.
        visit.previous = visit.previous.slice(1);
        visit.announced = false;
        redraw();
        return;
      }
      visit.pending = undefined;
      const anchor = pending.anchor;
      const row = anchor && rows().find((element) => positionKey(element.getAttribute(rowAttribute)!) === anchor.key);
      if (anchor && row) {
        if (visit.moving)
          (row.hasAttribute('tabindex') ? row : row.querySelector<HTMLElement>('a[href]'))?.focus({
            preventScroll: true,
          });
        window.scrollBy({ top: row.getBoundingClientRect().top - anchor.top, behavior: 'instant' });
      } else if (visit.moving) {
        const first = rows()[0];
        (first?.hasAttribute('tabindex') ? first : first?.querySelector<HTMLElement>('a[href]'))?.focus({
          preventScroll: true,
        });
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      if (anchor && !row) visit.missing = true;
      if (visit.moving || visit.missing) {
        visit.announced = false;
        visit.offered = undefined;
        visit.moving = false;
        visit.last = capture();
        save(visit.last);
        redraw();
      }
    }
  });
  useEffect(() => {
    if (!scope || !ready || busy || denied) return;
    const timer = window.setTimeout(remember, 150);
    return () => window.clearTimeout(timer);
  }, [scope, persist, ready, busy, denied, order, position.cursor]);

  // The owner can fill a waiting, empty head. A reader who has seen or dismissed items gets
  // only a membership comparison. A failed probe cannot replace a working timeline.
  const probe = useEffectEvent(async (signal: AbortSignal) => {
    const unseen = !visit.pending && !visit.moving && !visit.announced && !visit.baseline?.size;
    const current = await readHead(signal, unseen).catch(() => undefined);
    if (signal.aborted) return;
    visit.delay = current ? interval : Math.min(visit.delay * 2, 5 * interval);
    if (!current || current === 'unchanged') return;
    if (current === 'denied') {
      onRefused?.();
      return;
    }
    if (!visit.baseline) visit.baseline = new Set(current);
    const newer = current.some((id) => !visit.baseline!.has(id));
    visit.offered = newer ? new Set(current) : undefined;
    if (visit.announced !== newer) {
      visit.announced = newer;
      visit.inline = window.scrollY === 0;
      redraw();
    }
  });
  useEffect(() => {
    if (!scope || busy || !ready || paused || denied) return;
    let controller: AbortController | undefined;
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      if (document.hidden) return controller?.abort();
      const remaining = visit.delay - (Date.now() - visit.checked);
      if (remaining <= 0 && !controller) {
        visit.checked = Date.now();
        controller = new AbortController();
        void probe(controller.signal).finally(() => {
          controller = undefined;
        });
      }
      timer = window.setTimeout(check, remaining > 0 ? remaining : interval);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      controller?.abort();
    };
  }, [scope, persist, ready, busy, paused, denied]);

  function go(latest: boolean) {
    const target = latest ? firstPosition() : visit.previous[0];
    if (!scope || busy || !ready || !target || denied) return;
    const current = latest && window.scrollY === 0 && visit.last ? visit.last : capture();
    if (move(target, latest) === false) return;
    // A reload before the new reading arrives must still resume the outgoing one.
    save(current);
    if (latest) visit.previous = priorPlaces(current, visit.previous);
    visit.checked = Date.now();
    visit.delay = interval;
    visit.latest = latest;
    visit.moving = true;
    visit.missing = false;
    visit.pending = target;
  }
  const available = !!scope && ready && !denied;
  const refresh = available && (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title={m.feeds_reading_refresh()}
      aria-label={m.feeds_reading_refresh()}
      aria-disabled={busy}
      onClick={() => go(true)}
    >
      <RefreshCw aria-hidden className={busy && visit.moving ? 'motion-safe:animate-spin' : undefined} />
    </Button>
  );
  function dismiss(newer: boolean) {
    if (busy) return;
    if (newer) {
      visit.baseline = visit.offered;
      visit.announced = false;
    } else if (visit.missing) visit.missing = false;
    else visit.previous = visit.previous.slice(1);
    save(capture());
    redraw();
  }
  const count = visit.previous.length;
  const close = (newer: boolean) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="rounded-full"
      aria-label={!newer && !visit.missing && count > 1 ? m.feeds_reading_skip_place() : m.feeds_reading_dismiss()}
      aria-disabled={busy}
      onClick={() => dismiss(newer)}
    >
      <X aria-hidden />
    </Button>
  );
  // Give the notice its own line at the start. Deeper in the list, add no space above the reader.
  const notice = available && !paused && (
    <>
      {(count > 0 || visit.missing) && (
        <div className="flex min-w-0 justify-center py-2" role="status">
          <div className="flex h-fit max-w-full items-center rounded-full bg-muted">
            {visit.missing ? (
              <span className="ps-4 text-sm">{m.feeds_reading_missing()}</span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="ui-control rounded-full"
                aria-disabled={busy}
                aria-description={count > 1 ? m.feeds_reading_saved_places({ count }) : undefined}
                onClick={() => go(false)}
              >
                <Undo2 aria-hidden />
                {m.feeds_reading_return()}
                {count > 1 && (
                  <span data-slot="count" aria-hidden className="text-xs text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
              </Button>
            )}
            {close(false)}
          </div>
        </div>
      )}
      {visit.announced && (
        <div
          role="status"
          className={`pointer-events-none sticky top-[calc(var(--shell-header-height,4rem)+0.5rem)] z-10 flex min-w-0 justify-center ${visit.inline ? '' : 'h-0'}`}
        >
          <div className="pointer-events-auto flex h-fit max-w-full items-center rounded-full bg-background shadow-md ring-1 ring-border">
            <Button type="button" className="ui-control rounded-full" aria-disabled={busy} onClick={() => go(true)}>
              <ArrowUp aria-hidden />
              {m.feeds_reading_new()}
            </Button>
            {close(true)}
          </div>
        </div>
      )}
    </>
  );
  return { notice, refresh, latest: () => go(true) };
}
