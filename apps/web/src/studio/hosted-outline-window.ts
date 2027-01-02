import { readVersionWindow } from './read-version-window';
import { startTrail } from '../search/visited-pages';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { StudioFailure } from './contract';
import type { HostedOutlineWindowNative, HostedOutlineWindowPage, HostedRevision } from './hosted-contract';

export type HostedOutlineWindowState =
  | Readonly<{ kind: 'loading'; cursor: string | null }>
  | Readonly<{ kind: 'ready'; cursor: string | null; page: HostedOutlineWindowPage }>
  | Readonly<{ kind: 'failed'; cursor: string | null; error: StudioFailure }>
  | Readonly<{ kind: 'ended' }>;

/** Exact history inspection owns one page without entering the complete-tree edit adapter. */
export class HostedOutlineWindow {
  private state: HostedOutlineWindowState = { kind: 'loading', cursor: null };
  private paging: VersionNavigation = initialVersionNavigation();
  get navigation() {
    return this.paging;
  }
  private readonly origin;
  readonly revision: HostedRevision;
  private readonly unsubscribe: () => void;
  private readonly listeners = new Set<() => void>();
  private request: AbortController | null = null;
  private retired = false;

  constructor(
    private readonly native: HostedOutlineWindowNative,
    private readonly source: HistoricalReaderSource,
    private readonly accountId: string,
    revision: HostedRevision,
    private readonly ownerCurrent: () => boolean = () => true,
  ) {
    this.revision = { ...revision };
    this.origin = source.read();
    this.unsubscribe = source.subscribe(() => {
      if (!this.isCurrent()) this.retire();
    });
  }

  snapshot = (): HostedOutlineWindowState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  isCurrent = (): boolean => {
    const now = this.source.read();
    return (
      !this.retired &&
      this.ownerCurrent() &&
      this.origin.healthy &&
      now.healthy &&
      this.origin.credentialMode === 'session' &&
      now.credentialMode === 'session' &&
      this.origin.state === 'signed-in' &&
      now.state === 'signed-in' &&
      this.origin.subject === this.accountId &&
      now.subject === this.accountId &&
      this.origin.sourceId === now.sourceId &&
      this.origin.generation === now.generation
    );
  };

  private update(state: HostedOutlineWindowState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  private retire() {
    this.retired = true;
    this.request?.abort();
    this.request = null;
    this.paging = initialVersionNavigation();
    this.update({ kind: 'ended' });
  }
  dispose = () => {
    this.unsubscribe();
    this.retire();
  };

  /** Retry defaults to the failed cursor. A rejected continuation never falls back to page one. */
  load = async (cursor = this.state.kind === 'ended' ? null : this.state.cursor): Promise<void> => {
    const address =
      this.paging.staged?.cursor === cursor
        ? this.paging.staged
        : cursor === null
          ? { cursor, movement: 'first' as const }
          : null;
    return this.read(cursor, address);
  };

  /** Comparison must reopen the exact supplied position, even if it has become empty. */
  loadExact = (cursor: string | null) => this.read(cursor, null);

  private async read(cursor: string | null, address: VersionAddress | null) {
    if (!this.isCurrent()) {
      this.retire();
      return;
    }
    if (this.request) return;
    const request = new AbortController();
    this.request = request;
    this.update({ kind: 'loading', cursor });
    try {
      const group = await readVersionWindow(
        this.paging,
        address,
        cursor,
        request.signal,
        this.isCurrent,
        (position, signal) => this.native.readOutlineWindow({ revision: this.revision, cursor: position }, signal),
      );
      const { result } = group;
      cursor = group.cursor;
      if (address) address = { ...address, cursor };
      if (!this.isCurrent() || request.signal.aborted) {
        this.retire();
        return;
      }
      // A matched publication chapter can supply an exact address without its rank.
      this.paging = result.ok
        ? address
          ? admitVersionAddress(this.paging, address)
          : { admitted: true, cursor, trail: startTrail(cursor ?? undefined), staged: null }
        : { ...this.paging, staged: address };
      this.update(
        result.ok ? { kind: 'ready', cursor, page: result.value } : { kind: 'failed', cursor, error: result.error },
      );
    } catch {
      if (!this.isCurrent() || request.signal.aborted) return this.retire();
      this.paging = { ...this.paging, staged: address };
      this.update({ kind: 'failed', cursor, error: { kind: 'unavailable', message: '' } });
    } finally {
      if (this.request === request) this.request = null;
    }
  }

  move = async (movement: VersionMovement): Promise<void> => {
    if (this.state.kind !== 'ready' && !(this.state.kind === 'failed' && movement === 'first')) return;
    const address = versionAddress(
      this.paging,
      movement,
      this.state.kind === 'ready' ? this.state.page.nextCursor : null,
    );
    if (address) await this.read(address.cursor, address);
  };
}
