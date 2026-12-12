import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { StudioFailure } from './contract';
import {
  hostedOpeningVisibility,
  sameHostedViewer,
  type HostedBookNative,
  type HostedHistoryEntry,
  type HostedHistoryPage,
  type HostedOutlineWindowNative,
  type HostedOwnerBook,
  type HostedOwnerViewer,
} from './hosted-contract';
import { HostedOutlineWindow, type HostedOutlineWindowState } from './hosted-outline-window';
import { HostedReleaseReaderLinkProjection } from './hosted-release-reader-link';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';

/** Only a current owner inventory row or hosted workspace supplies this binding. */
export type HostedHistoryBinding = Readonly<{
  native: Pick<HostedBookNative, 'listHistory'>;
  catalogueId: string;
  accountId: string;
  inventory?: Readonly<{ book: HostedOwnerBook; viewer: HostedOwnerViewer }>;
  isCurrent: () => boolean;
}>;
export type HostedHistorySelection =
  | Readonly<{ kind: 'none' }>
  | (Exclude<HostedOutlineWindowState, { kind: 'ended' }> &
      Readonly<{ entry: HostedHistoryEntry; hasPrevious: boolean }>);
export type InspectedHistoryPage = Extract<HostedHistorySelection, { kind: 'ready' }>;
export type HostedHistoryState =
  | Readonly<{ kind: 'loading'; cursor: string | null }>
  | Readonly<{ kind: 'failed'; cursor: string | null; error: StudioFailure }>
  | Readonly<{
      kind: 'ready';
      cursor: string | null;
      page: HostedHistoryPage;
      hasPrevious: boolean;
      selection: HostedHistorySelection;
    }>
  | Readonly<{ kind: 'ended' }>;

// Beyond the bounded back stack retain only a digest for detecting long forward cycles.
async function cursorDigest(cursor: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cursor));
  return String.fromCharCode(...new Uint8Array(digest));
}

/** A mounted, session-bound directory and inspector. It has no draft or publication command port. */
export class HostedHistoryVisit {
  private state: HostedHistoryState = { kind: 'loading', cursor: null };
  private readonly origin;
  private readonly unsubscribe: () => void;
  private readonly listeners = new Set<() => void>();
  private readonly consumed = new Set<string>();
  private navigation = initialVersionNavigation();
  private pageRequest: AbortController | null = null;
  private detail: {
    window: HostedOutlineWindow;
    unsubscribe: () => void;
    navigation: VersionNavigation;
  } | null = null;
  private retired = false;

  constructor(
    private readonly binding: HostedHistoryBinding,
    private readonly source: HistoricalReaderSource,
    private readonly outlineNative: HostedOutlineWindowNative,
  ) {
    this.origin = source.read();
    this.unsubscribe = source.subscribe(() => {
      if (!this.isCurrent()) this.retire();
    });
  }

  snapshot = (): HostedHistoryState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  isCurrent = (): boolean => {
    const now = this.source.read();
    return (
      !this.retired &&
      this.binding.isCurrent() &&
      this.origin.healthy &&
      this.origin.state === 'signed-in' &&
      this.origin.subject === this.binding.accountId &&
      now.healthy &&
      now.state === 'signed-in' &&
      now.subject === this.binding.accountId &&
      now.sourceId === this.origin.sourceId &&
      now.generation === this.origin.generation
    );
  };

  private update(state: HostedHistoryState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  private clearDetail() {
    const detail = this.detail;
    this.detail = null;
    detail?.unsubscribe();
    detail?.window.dispose();
  }
  private retire() {
    this.retired = true;
    this.pageRequest?.abort();
    this.pageRequest = null;
    this.clearDetail();
    this.consumed.clear();
    this.navigation = initialVersionNavigation();
    this.update({ kind: 'ended' });
  }
  dispose = () => {
    this.unsubscribe();
    this.retire();
  };

  load = async (): Promise<void> => {
    await this.readPage(this.navigation.staged ?? { cursor: null, movement: 'first' });
  };

  private async readPage(address: VersionAddress) {
    if (!this.isCurrent()) {
      this.retire();
      return;
    }
    if (this.pageRequest) return;
    const { cursor, movement } = address;
    this.navigation = { ...this.navigation, staged: address };
    const request = new AbortController();
    this.pageRequest = request;
    this.clearDetail();
    // Previous rows and exact outlines disappear as soon as their page is replaced or fails.
    this.update({ kind: 'loading', cursor });
    try {
      const result = await this.binding.native.listHistory(this.binding.catalogueId, cursor, request.signal);
      if (!this.isCurrent() || request.signal.aborted) {
        this.retire();
        return;
      }
      if (!result.ok) {
        this.update({ kind: 'failed', cursor, error: result.error });
        return;
      }
      const page = result.value;
      // Pop before comparing the returned continuation. The page just left is a valid next page.
      const admitted = admitVersionAddress(this.navigation, address);
      const dropped =
        movement === 'next' && admitted.predecessors.length === this.navigation.predecessors.length
          ? this.navigation.predecessors[0]
          : null;
      const [older, continuation] = await Promise.all([
        dropped ? cursorDigest(dropped) : null,
        movement !== 'first' && page.nextCursor && this.consumed.size ? cursorDigest(page.nextCursor) : null,
      ]);
      if (!this.isCurrent() || request.signal.aborted) return this.retire();
      if (
        page.nextCursor !== null &&
        (page.nextCursor === cursor ||
          admitted.predecessors.includes(page.nextCursor) ||
          page.nextCursor === dropped ||
          (continuation && this.consumed.has(continuation)))
      ) {
        this.update({
          kind: 'failed',
          cursor,
          error: { kind: 'stale', message: 'This history continuation repeated a page. Restart history.' },
        });
        return;
      }
      if (movement === 'first') this.consumed.clear();
      if (older) this.consumed.add(older);
      this.navigation = admitted;
      this.update({
        kind: 'ready',
        cursor,
        page,
        hasPrevious: admitted.predecessors.length > 0,
        selection: { kind: 'none' },
      });
    } catch {
      if (!this.isCurrent() || request.signal.aborted) return this.retire();
      this.update({ kind: 'failed', cursor, error: { kind: 'unavailable', message: 'Book history is unavailable.' } });
    } finally {
      if (this.pageRequest === request) this.pageRequest = null;
    }
  }

  private async move(movement: VersionMovement) {
    if (this.state.kind !== 'ready' && movement !== 'first') return;
    const next = this.state.kind === 'ready' ? this.state.page.nextCursor : null;
    const address = versionAddress(this.navigation, movement, next);
    if (address) await this.readPage(address);
  }
  next = () => this.move('next');
  previous = () => this.move('previous');
  restart = () => this.move('first');
  closeSelection = () => {
    this.clearDetail();
    if (this.state.kind === 'ready') this.update({ ...this.state, selection: { kind: 'none' } });
  };

  canCheckReader(selection: InspectedHistoryPage): boolean {
    const { inventory, catalogueId, accountId } = this.binding;
    const { entry, page } = selection;
    return (
      !!inventory &&
      this.isCurrent() &&
      this.state.kind === 'ready' &&
      this.state.selection === selection &&
      inventory.viewer.accountId === accountId &&
      inventory.book.catalogueId === catalogueId &&
      hostedOpeningVisibility(inventory.book) === 'published' &&
      entry.isCurrentRelease &&
      entry.kind === 'publication' &&
      entry.catalogueId === catalogueId &&
      entry.revisionId === inventory.book.publicationId &&
      entry.sourceRevisionId !== null &&
      page.kind === 'publication' &&
      page.catalogueId === catalogueId &&
      page.revisionId === entry.revisionId &&
      page.sourceRevisionId === entry.sourceRevisionId &&
      page.items.some((row) => row.kind === 'chapter' && row.availability === 'available')
    );
  }

  /** No reader probes while listing history. The selected window proves that this release is nonempty. */
  async checkReader(selection: InspectedHistoryPage, signal: AbortSignal) {
    const { inventory, accountId, catalogueId } = this.binding;
    const current = () => !signal.aborted && this.canCheckReader(selection);
    if (!inventory || !current()) return null;
    const [{ hostedBookNative }, { admitPublicHostedRelease }] = await Promise.all([
      import('./hosted-actions'),
      import('./hosted-release-reader-link-public'),
    ]);
    if (!current()) return null;
    const owner = await hostedBookNative.readOwn(accountId, catalogueId, signal, inventory.viewer);
    if (!current() || !owner.ok || !sameHostedViewer(owner.value.viewer, inventory.viewer)) return null;
    const link = new HostedReleaseReaderLinkProjection(catalogueId, current, admitPublicHostedRelease);
    await link.confirmBounded(
      owner.value.item,
      { catalogueId, revisionId: selection.entry.revisionId, nonempty: true },
      signal,
    );
    return link.snapshot();
  }

  inspect = async (revisionId: string): Promise<void> => {
    if (!this.isCurrent()) {
      this.retire();
      return;
    }
    if (this.state.kind !== 'ready') return;
    const entry = this.state.page.items.find((item) => item.revisionId === revisionId);
    if (!entry) return;
    this.clearDetail();
    // The selected metadata pins all revision operands; the window also pins this viewer generation.
    const window = new HostedOutlineWindow(
      this.outlineNative,
      this.source,
      this.binding.accountId,
      {
        catalogueId: entry.catalogueId,
        kind: entry.kind,
        revisionId: entry.revisionId,
        sourceRevisionId: entry.sourceRevisionId,
      },
      this.isCurrent,
    );
    const unsubscribe = window.subscribe(() => {
      const detail = this.detail;
      if (detail?.window !== window) return;
      if (!this.isCurrent()) {
        this.retire();
        return;
      }
      if (this.state.kind !== 'ready') return;
      const outline = window.snapshot();
      if (outline.kind === 'ended') {
        this.retire();
      } else if (outline.kind === 'failed' && outline.error.kind === 'denied') {
        const cursor = this.state.cursor;
        this.clearDetail();
        this.update({ kind: 'failed', cursor, error: outline.error });
      } else {
        if (outline.kind === 'ready' && detail.navigation.staged)
          detail.navigation = admitVersionAddress(detail.navigation, detail.navigation.staged);
        this.update({
          ...this.state,
          selection: { ...outline, entry, hasPrevious: detail.navigation.predecessors.length > 0 },
        });
      }
    });
    this.detail = { window, unsubscribe, navigation: initialVersionNavigation() };
    await this.moveOutline('first');
  };

  private async moveOutline(movement: VersionMovement | 'retry') {
    const detail = this.detail;
    if (!detail) return;
    const outline = detail.window.snapshot();
    if (movement !== 'first' && (movement === 'retry' ? outline.kind !== 'failed' : outline.kind !== 'ready')) return;
    const next = outline.kind === 'ready' ? outline.page.nextCursor : null;
    const address = versionAddress(detail.navigation, movement, next);
    if (!address) return;
    detail.navigation = { ...detail.navigation, staged: address };
    await detail.window.load(address.cursor);
  }
  retryOutline = () => this.moveOutline('retry');
  nextOutline = () => this.moveOutline('next');
  previousOutline = () => this.moveOutline('previous');
}
