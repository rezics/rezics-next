import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
/** Navigation coordinates only. Admission and private data stay with the current reader. */
export type BuyerHistoryList = 'orders' | 'entitlements';
export type BuyerHistoryCursor = string | null;
export type BuyerHistoryMovement = PageMove;
export type BuyerHistoryIntent = Readonly<{
  list: BuyerHistoryList;
  cursor: BuyerHistoryCursor;
  movement: BuyerHistoryMovement;
}>;

type Path = {
  current: BuyerHistoryCursor | undefined;
  trail: PageTrail;
  pending: BuyerHistoryIntent | undefined;
};

export type BuyerHistoryWindow = Readonly<{
  current: BuyerHistoryCursor | undefined;
  previous: BuyerHistoryCursor | undefined;
  predecessorCount: number;
  trail: PageTrail;
  pending: BuyerHistoryIntent | undefined;
}>;

const emptyPath = (): Path => ({ current: undefined, trail: startTrail(undefined), pending: undefined });

/**
 * One instance belongs to one admitted visit, never a module cache or browser storage.
 * The receiving owner calls admit only after its exact current-reader ready response.
 * No method reads, authorizes, settles a command, or retains a former list body.
 */
export class BuyerHistoryWindows {
  private paths: Record<BuyerHistoryList, Path> = { orders: emptyPath(), entitlements: emptyPath() };
  private retired = false;

  window(list: BuyerHistoryList): BuyerHistoryWindow {
    const path = this.paths[list];
    return {
      current: path.current,
      previous: path.trail.prior.length ? (path.trail.prior.at(-1) ?? null) : undefined,
      trail: path.trail,
      predecessorCount: path.trail.prior.length,
      pending: path.pending,
    };
  }

  /** A direct later entry has a current coordinate but no invented predecessor. */
  admitEntry(list: BuyerHistoryList, cursor: BuyerHistoryCursor): boolean {
    const path = this.paths[list];
    if (this.retired || path.pending || path.current === cursor) return false;
    // Browser Back may target an already admitted predecessor. Never rank an unknown address.
    path.trail = advanceTrail(path.trail, path.current ?? undefined, cursor ?? undefined, 'previous');
    path.current = cursor;
    return true;
  }

  /** Stage before dispatch/navigation. Failure keeps this same ticket for explicit Retry. */
  stage(list: BuyerHistoryList, movement: BuyerHistoryMovement, next?: BuyerHistoryCursor) {
    const path = this.paths[list];
    if (this.retired || path.current === undefined || path.pending) return undefined;
    const cursor =
      movement === 'previous'
        ? next === undefined
          ? this.window(list).previous
          : next
        : movement === 'first'
          ? null
          : next;
    if (movement === 'previous' && !path.trail.prior.includes(cursor ?? undefined)) return undefined;
    if (movement === 'next' && (!cursor || cursor === path.current || path.trail.prior.includes(cursor)))
      return undefined;
    if (cursor === undefined) return undefined;
    const intent: BuyerHistoryIntent = Object.freeze({ list, cursor, movement });
    path.pending = intent;
    return intent;
  }

  /**
   * Only the initiating ticket can commit. A late success after cancellation, replacement
   * or another movement must not pop/branch a path. Rejected reads never call this method.
   */
  admit(intent: BuyerHistoryIntent): boolean {
    const path = this.paths[intent.list];
    if (this.retired || path.pending !== intent) return false;
    path.trail = advanceTrail(path.trail, path.current ?? undefined, intent.cursor ?? undefined, intent.movement);
    path.current = intent.cursor;
    path.pending = undefined;
    return true;
  }

  /** Cancellation consumes the ticket; it does not admit its requested coordinate. */
  cancel(intent: BuyerHistoryIntent): void {
    const path = this.paths[intent.list];
    if (path.pending === intent) path.pending = undefined;
  }

  /** Called synchronously by the existing visit owner for every replacement or disposal. */
  retire(): void {
    this.retired = true;
    this.paths = { orders: emptyPath(), entitlements: emptyPath() };
  }
}
