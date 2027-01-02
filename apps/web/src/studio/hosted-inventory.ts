import { m } from '../paraglide/messages.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { advanceTrail, startTrail, type PageTrail } from '../search/visited-pages';
import type { StudioFailure, StudioResult } from './contract';
import {
  sameHostedViewer,
  type HostedBookNative,
  type HostedOwnerBinding,
  type HostedOwnerBook,
  type HostedOwnerInventory,
  type HostedOwnerViewer,
} from './hosted-contract';

export type HostedInventoryState =
  | Readonly<{ kind: 'loading'; cursor: string | null; previous?: HostedOwnerInventory; retry?: boolean }>
  | Readonly<{ kind: 'ready'; cursor: string | null; page: HostedOwnerInventory }>
  | Readonly<{ kind: 'failed'; cursor: string | null; error: StudioFailure }>
  | Readonly<{ kind: 'ended' }>;

/** One mounted inventory. Session replacement retires it permanently, including equal-account replacement. */
export class HostedInventoryVisit {
  private state: HostedInventoryState;
  private binding: HostedOwnerBinding | undefined;
  private readonly origin;
  private readonly unsubscribe: () => void;
  private readonly listeners = new Set<() => void>();
  private readonly consumed = new Set<string>();
  private navigation: { cursor: string | undefined; trail: PageTrail };
  private request: AbortController | null = null;
  private retired = false;

  constructor(
    private readonly native: Pick<HostedBookNative, 'listOwn'>,
    readonly source: HistoricalReaderSource,
    private readonly accountId: string,
    cursor: string | null = null,
  ) {
    this.origin = source.read();
    this.navigation = { cursor: cursor ?? undefined, trail: startTrail(cursor ?? undefined) };
    this.state = { kind: 'loading', cursor };
    this.unsubscribe = source.subscribe(() => {
      if (!this.isCurrent()) this.retire();
    });
  }

  snapshot = (): HostedInventoryState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  isCurrent = (): boolean => {
    const now = this.source.read();
    return (
      !this.retired &&
      now.healthy &&
      this.origin.healthy &&
      this.origin.state === 'signed-in' &&
      this.origin.subject === this.accountId &&
      now.state === 'signed-in' &&
      now.subject === this.accountId &&
      now.sourceId === this.origin.sourceId &&
      now.generation === this.origin.generation
    );
  };

  canRestart = () => this.state.kind === 'failed' && this.state.cursor !== null && this.state.error.kind === 'stale';

  /** A write session and an admitted viewer are both required, including during paging recovery. */
  authorViewer = () =>
    this.origin.csrfReady &&
    this.isCurrent() &&
    (this.state.kind !== 'failed' || this.state.error.kind === 'unavailable' || this.canRestart())
      ? this.binding?.viewer
      : undefined;

  private update(state: HostedInventoryState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private retire() {
    this.retired = true;
    this.request?.abort();
    this.request = null;
    this.binding = undefined;
    this.navigation = { cursor: undefined, trail: startTrail(undefined) };
    this.consumed.clear();
    this.update({ kind: 'ended' });
  }

  dispose = () => {
    this.unsubscribe();
    this.retire();
  };

  load = async (cursor = this.state.kind === 'ended' ? null : this.state.cursor): Promise<void> => {
    if (!this.isCurrent()) {
      this.retire();
      return;
    }
    if (this.request) return;
    if (this.state.kind === 'failed' && this.state.error.kind !== 'unavailable') {
      if (!this.canRestart()) return;
      cursor = null;
    }
    // A fresh traversal can legitimately return a previously consumed page boundary.
    const from = this.navigation;
    const back = cursor !== null ? from.trail.prior.lastIndexOf(cursor) : -1;
    if (cursor === null) this.consumed.clear();
    const request = new AbortController();
    this.request = request;
    // A restored document must not keep offering the old opening's visibility actions.
    const previous = this.state.kind === 'ready' && cursor !== this.state.cursor ? this.state.page : null;
    this.update({
      kind: 'loading',
      cursor,
      ...(previous ? { previous } : {}),
      retry: this.state.kind === 'failed',
    });
    try {
      const result = await this.native.listOwn(this.accountId, cursor, request.signal, this.binding);
      if (!this.isCurrent() || request.signal.aborted) {
        this.retire();
        return;
      }
      if (!result.ok) {
        this.update({ kind: 'failed', cursor, error: result.error });
        return;
      }
      const page = result.value;
      if (
        page.viewer.accountId !== this.accountId ||
        (this.binding && !sameHostedViewer(page.viewer, this.binding.viewer))
      ) {
        this.retire();
        return;
      }
      if (
        this.binding &&
        (page.scope.kind !== this.binding.scope.kind || page.scope.route !== this.binding.scope.route)
      ) {
        this.update({
          kind: 'failed',
          cursor,
          error: { kind: 'denied', message: m.arc_entry_books_scope_changed() },
        });
        return;
      }
      // The selected page may offer any boundary we just passed on the return trip.
      if (back >= 0) {
        for (const skipped of [...from.trail.prior.slice(back + 1), from.cursor])
          if (skipped !== undefined) this.consumed.delete(skipped);
      }
      if (page.nextCursor !== null && (page.nextCursor === cursor || this.consumed.has(page.nextCursor))) {
        this.update({
          kind: 'failed',
          cursor,
          error: { kind: 'stale', message: m.arc_entry_books_page_stale() },
        });
        return;
      }
      // Sparse native pages can be empty and still have an exact raw-key continuation.
      if (cursor !== null) this.consumed.add(cursor);
      const target = cursor ?? undefined;
      if (target !== from.cursor) {
        const movement = cursor === null ? 'first' : back >= 0 ? 'previous' : 'next';
        this.navigation = { cursor: target, trail: advanceTrail(from.trail, from.cursor, target, movement) };
      }
      this.binding = { scope: page.scope, viewer: this.binding?.viewer ?? page.viewer };
      this.update({ kind: 'ready', cursor, page });
    } catch {
      if (!this.isCurrent() || request.signal.aborted) return this.retire();
      this.update({
        kind: 'failed',
        cursor,
        error: { kind: 'unavailable', message: m.studio_books_service_unavailable() },
      });
    } finally {
      if (this.request === request) this.request = null;
    }
  };

  /** Read a search window under this visit's admission, leaving ordinary paging in place. */
  async readWorks(cursor: string | null, signal: AbortSignal): Promise<StudioResult<HostedOwnerInventory>> {
    const state = this.state;
    const binding = this.binding;
    if (!this.isCurrent() || state.kind !== 'ready' || !binding) throw new Error('Inventory closed');
    const result = await this.native.listOwn(this.accountId, cursor, signal, binding);
    if (signal.aborted || !this.isCurrent() || this.state !== state) throw new Error('Inventory changed');
    if (result.ok) {
      const { viewer, scope } = result.value;
      if (
        !sameHostedViewer(viewer, binding.viewer) ||
        scope.kind !== binding.scope.kind ||
        scope.route !== binding.scope.route
      ) {
        this.retire();
        throw new Error('Inventory binding changed');
      }
    } else if (result.error.kind !== 'unavailable' && result.error.kind !== 'stale') {
      this.update({ kind: 'failed', cursor, error: result.error });
    }
    return result;
  }

  /** Keep old page choices in place and inert until a replacement is admitted. */
  position = () => this.navigation;

  next = async (): Promise<void> => {
    if (this.state.kind === 'ready' && this.state.page.nextCursor !== null) await this.load(this.state.page.nextCursor);
  };
}

export function hostedBookAnchor(catalogueId: string) {
  return `studio-book-${catalogueId}`;
}

/** This URL carries a native viewer comparison, never an account or home authorization claim. */
export function hostedOwnerBookSearch(book: HostedOwnerBook, viewer: HostedOwnerViewer) {
  return {
    catalogueId: book.catalogueId,
    ownerAccount: viewer.accountId,
    ownerEpoch: String(viewer.authnEpoch),
  };
}

export function hostedOwnerBookHref(book: HostedOwnerBook, viewer: HostedOwnerViewer, append = false): string {
  const query = new URLSearchParams(hostedOwnerBookSearch(book, viewer));
  if (append) query.set('append', '1');
  return `/studio?${query}`;
}
