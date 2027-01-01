import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { membershipDelays } from '../membership-progress';
import type {
  MemberAddress,
  MemberAdditionIntent,
  MemberPage,
  MemberPageRead,
  MemberRemovalIntent,
  MemberRemovalReceipt,
  MemberRemovalResult,
  MemberRow,
  MemberSelectionAddress,
  MemberSelectionRead,
  RealmMembersSource,
} from './source';
import {
  acceptWindowMove,
  clearStagedMove,
  emptyWindowNavigation,
  sameCoordinate,
  stageWindowMove,
  type StagedWindowMove,
  type WindowDirection,
  type WindowNavigation,
} from './window-navigation';

type DisclosedRow = Extract<MemberRow, { kind: 'disclosed' }>;
type Selection = {
  address: MemberSelectionAddress;
  read: MemberSelectionRead | { kind: 'loading' };
  /** Kept only while the same exact selection is refreshing its explicit status. */
  previous?: Extract<MemberSelectionRead, { kind: 'ready' }>;
  refreshAbsence?: true;
};

export type MembersSnapshot = {
  read: MemberPageRead | { kind: 'loading' | 'retired' };
  address: MemberAddress;
  selection: Selection | null;
  /** The latest accepted addition is a status address, never a reusable command. */
  addition?: MemberSelectionAddress;
  moving?: true;
  removing?: true;
  removal?:
    | { kind: 'changed' }
    | {
        kind: 'accepted';
        receipt: MemberRemovalReceipt;
        authority: string;
        status: 'pending' | 'checking' | 'ended' | 'unavailable';
      };
};

/** One current page, bounded coordinate history, one exact selection, no cached command authority. */
export class RealmMembersVisit {
  private value: MembersSnapshot;
  private rows = new Map<string, DisclosedRow>();
  private listeners = new Set<() => void>();
  private connection = 0;
  private connected = false;
  private retired = false;
  private pageOperation = 0;
  private selectedOperation = 0;
  private pageBusy = false;
  private rosterRead?: AbortController;
  private accountRead?: AbortController;

  private cancelReads() {
    this.rosterRead?.abort();
    this.accountRead?.abort();
  }

  private removalInFlight: object | undefined;
  private navigation: WindowNavigation = emptyWindowNavigation();
  private stop: (() => void) | undefined;
  private observation: ReturnType<NonNullable<RealmMembersSource['observe']>> | undefined;

  constructor(
    private readonly realmId: string,
    private readonly source: RealmMembersSource,
    private readonly current: () => boolean = () => true,
    private readonly watch?: (listener: () => void) => () => void,
  ) {
    this.value = {
      read: { kind: 'loading' },
      address: { realmId, cursor: null },
      selection: null,
    };
  }

  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private admitted() {
    if (!this.current() || this.observation?.current() === false) this.retire();
    return this.connected && !this.retired;
  }

  /** Deferred UI effects share the same caller and producer lifetime as reads. */
  isCurrent = () => this.admitted();

  retire = () => {
    if (this.retired) return;
    this.retired = true;
    this.cancelReads();
    this.connection++;
    this.pageOperation++;
    this.selectedOperation++;
    this.stop?.();
    this.stop = undefined;
    this.observation = undefined;
    this.rows.clear();
    this.pageBusy = false;
    this.removalInFlight = undefined;
    this.navigation = emptyWindowNavigation();
    this.value = {
      read: { kind: 'retired' },
      address: { realmId: this.realmId, cursor: null },
      selection: null,
    };
    this.emit();
  };

  /** Reconnecting for React effect replay starts fresh work; disconnected responses stay obsolete. */
  connect = () => {
    if (this.retired) return () => {};
    this.connected = true;
    this.connection++;
    // Effect replay reconnects this visit, not a new producer lifetime. In particular, a
    // change while unsubscribed must not acquire a fresh observation and revive old data.
    this.observation ??= this.source.observe?.();
    const changed = () => {
      this.admitted();
    };
    const stopCaller = this.watch?.(changed);
    const stopSource = this.observation?.subscribe(changed);
    this.stop = () => {
      stopCaller?.();
      stopSource?.();
    };
    if (this.retired) {
      this.stop();
      this.stop = undefined;
    }
    if (this.admitted()) {
      const address = { realmId: this.realmId, cursor: null };
      const move = stageWindowMove(this.navigation, 'initial', address, null);
      void this.readPage(move);
    }
    return () => {
      this.connected = false;
      this.cancelReads();
      this.connection++;
      this.pageOperation++;
      this.selectedOperation++;
      this.pageBusy = false;
      this.removalInFlight = undefined;
      this.stop?.();
      this.stop = undefined;
      this.rows.clear();
      this.navigation = emptyWindowNavigation();
      if (!this.retired)
        this.value = {
          read: { kind: 'loading' },
          address: { realmId: this.realmId, cursor: null },
          selection: null,
        };
      queueMicrotask(() => {
        if (!this.connected) this.retire();
      });
    };
  };

  private index(page: MemberPage): Map<string, DisclosedRow> | null {
    if (
      page.realm.id !== this.realmId ||
      !page.realm.label ||
      !page.authority ||
      !Number.isSafeInteger(this.source.pageBound) ||
      this.source.pageBound < 1 ||
      page.rows.length > this.source.pageBound ||
      (page.next !== null && (typeof page.next !== 'string' || !page.next))
    )
      return null;
    const index = new Map<string, DisclosedRow>();
    for (const row of page.rows) {
      if (row.kind === 'concealed') continue;
      const { identity } = row;
      if (
        !identity.accountId ||
        !identity.reference ||
        !identity.label ||
        !row.membershipInterval ||
        index.has(identity.accountId)
      )
        return null;
      index.set(identity.accountId, row);
    }
    return index;
  }

  private async readPage(move: StagedWindowMove): Promise<boolean> {
    if (!this.admitted() || this.pageBusy || this.navigation.staged !== move) return false;
    this.cancelReads();
    this.rosterRead = new AbortController();
    const { signal } = this.rosterRead;
    let address = move.target;
    const operation = ++this.pageOperation;
    const connection = this.connection;
    this.pageBusy = true;
    this.selectedOperation++;
    this.rows.clear();
    // Keep the admitted rows for display only. The cleared index and pageBusy block selection.
    this.value =
      move.direction !== 'initial' && this.value.read.kind === 'ready' && !this.value.selection
        ? { ...this.value, moving: true }
        : {
            read: { kind: 'loading' },
            address,
            selection: null,
            ...(this.value.addition ? { addition: this.value.addition } : {}),
            ...(this.value.removal ? { removal: this.value.removal } : {}),
          };
    this.emit();
    let read: MemberPageRead;
    try {
      const current = () =>
        this.admitted() &&
        connection === this.connection &&
        operation === this.pageOperation &&
        this.navigation.staged === move;
      let waits = 0;
      const turn = await readSparseWindows<MemberPageRead>({
        cursor: address.cursor,
        signal,
        current,
        prior: move.direction === 'more' ? [...this.trail.prior, this.navigation.current?.cursor] : [],
        read: async (cursor, signal) => {
          // Stage the exact attempted address. A failed continuation retries here.
          move.target = address = { realmId: this.realmId, cursor };
          let response = await this.source.readPage({ ...address }, signal);
          while (response.kind === 'preparing' && waits < membershipDelays.length - 1 && current()) {
            await nextVisibleRead(signal, membershipDelays[++waits]);
            if (!current()) return { kind: 'failed' };
            response = await this.source.readPage({ ...address }, signal);
          }
          if (response.kind === 'ready') {
            if (!this.index(response.page) || (move.authority !== null && move.authority !== response.page.authority))
              return { kind: 'unavailable' };
            move.authority ??= response.page.authority;
          }
          return response;
        },
        next: (response) =>
          move.direction !== 'reload' &&
          move.direction !== 'previous' &&
          response.kind === 'ready' &&
          !response.page.rows.length
            ? response.page.next
            : null,
      });
      read = turn.reason === 'cycle' ? { kind: 'unavailable' } : turn.value;
    } catch {
      read = { kind: 'failed' };
    } finally {
      if (connection === this.connection && operation === this.pageOperation) this.pageBusy = false;
    }
    if (
      !this.admitted() ||
      connection !== this.connection ||
      operation !== this.pageOperation ||
      this.navigation.staged !== move
    )
      return false;
    if (read.kind === 'ready') {
      const index = this.index(read.page);
      if (!index || (move.authority !== null && read.page.authority !== move.authority)) {
        read = { kind: 'unavailable' };
      } else {
        this.rows = index;
        this.navigation = acceptWindowMove(this.navigation, move);
      }
    }
    if (read.kind === 'denied') this.navigation = clearStagedMove(this.navigation, move);
    this.value = {
      read,
      address: read.kind === 'denied' ? { realmId: this.realmId, cursor: null } : address,
      selection: null,
      ...(this.value.addition &&
      read.kind !== 'denied' &&
      (read.kind !== 'ready' || read.page.authority === this.value.addition.authority)
        ? { addition: this.value.addition }
        : {}),
      ...(this.value.removal && read.kind !== 'denied' ? { removal: this.value.removal } : {}),
    };
    this.emit();
    return read.kind === 'ready' && sameCoordinate(this.navigation.current, address);
  }

  get trail() {
    return this.navigation.trail;
  }

  canPrevious = () => this.trail.prior.length > 0 && this.value.read.kind === 'ready';

  canFirst = () =>
    this.navigation.current !== null && this.navigation.current.cursor !== null && this.value.read.kind === 'ready';

  moreAddress = (): MemberAddress | null => {
    if (!this.admitted() || this.value.read.kind !== 'ready' || this.value.selection) return null;
    const next = this.value.read.page.next;
    return next === null ? null : { realmId: this.realmId, cursor: next };
  };

  previousAddress = (target = this.trail.prior.at(-1)): MemberAddress | null => {
    if (!this.admitted() || !this.canPrevious() || this.value.selection) return null;
    return this.trail.prior.includes(target) ? { realmId: this.realmId, cursor: target ?? null } : null;
  };

  firstAddress = (): MemberAddress | null => {
    if (!this.admitted() || !this.canFirst() || this.value.selection) return null;
    return { realmId: this.realmId, cursor: null };
  };

  isAcceptedAddress = (address: MemberAddress) =>
    this.admitted() && this.value.read.kind === 'ready' && sameCoordinate(this.navigation.current, address);

  private beginMove(direction: Exclude<WindowDirection, 'initial'>, target: MemberAddress): StagedWindowMove | null {
    if (
      !this.admitted() ||
      this.pageBusy ||
      this.value.read.kind !== 'ready' ||
      this.value.selection ||
      (this.value.removal?.kind === 'accepted' && this.value.removal.status === 'checking')
    )
      return null;
    return stageWindowMove(this.navigation, direction, target, this.value.read.page.authority);
  }

  more = async (): Promise<boolean> => {
    const target = this.moreAddress();
    if (!target) return false;
    const move = this.beginMove('more', target);
    return move ? this.readPage(move) : false;
  };

  previous = async (cursor?: string): Promise<boolean> => {
    const target = this.previousAddress(cursor);
    if (!target) return false;
    const move = this.beginMove('previous', target);
    return move ? this.readPage(move) : false;
  };

  first = async (): Promise<boolean> => {
    if (!this.admitted() || this.pageBusy || this.value.read.kind !== 'ready' || this.value.selection) return false;
    const move = this.beginMove('first', { realmId: this.realmId, cursor: null });
    return move ? this.readPage(move) : false;
  };

  refreshPage = async (): Promise<boolean> => {
    const target = this.navigation.current;
    if (!target) return false;
    const move = this.beginMove('reload', target);
    return move ? this.readPage(move) : false;
  };

  retryPage = async () => {
    if (
      this.value.read.kind !== 'failed' &&
      this.value.read.kind !== 'unavailable' &&
      this.value.read.kind !== 'preparing'
    )
      return;
    const move = this.navigation.staged;
    if (!move) return false;
    return this.readPage(move);
  };

  /** Existing callers that explicitly refresh the roster continue to read the cursor-free first page. */
  refresh = this.first;

  select = async (accountId: string) => {
    if (!this.admitted() || this.pageBusy || this.value.read.kind !== 'ready') return;
    const row = this.rows.get(accountId);
    if (!row) return;
    return this.readSelected({
      realmId: this.realmId,
      accountId: row.identity.accountId,
      membershipInterval: row.membershipInterval,
      authority: this.value.read.page.authority,
    });
  };

  /** Inspect one deliberately entered Account ID without inferring a membership interval. */
  inspectAccount = async (accountId: string) => {
    if (!this.admitted() || this.pageBusy || this.value.read.kind !== 'ready') return;
    return this.readSelected({
      realmId: this.realmId,
      accountId,
      authority: this.value.read.page.authority,
    });
  };

  private async readSelected(
    address: MemberSelectionAddress,
    options: { allowEpisodeChange?: boolean; confirmingAddition?: boolean } = {},
  ): Promise<MemberSelectionRead | null> {
    if (!this.admitted() || this.removalInFlight || this.value.read.kind !== 'ready') return null;
    const connection = this.connection;
    this.accountRead?.abort();
    this.accountRead = new AbortController();
    const { signal } = this.accountRead;
    const operation = ++this.selectedOperation;
    const pageOperation = this.pageOperation;
    const previous = this.value.selection;
    let previousRead: Extract<MemberSelectionRead, { kind: 'ready' }> | undefined;
    if (
      previous &&
      previous.address.realmId === address.realmId &&
      previous.address.accountId === address.accountId &&
      previous.address.authority === address.authority &&
      previous.address.membershipInterval === address.membershipInterval
    ) {
      previousRead = previous.read.kind === 'ready' ? previous.read : previous.previous;
    }
    const enteredAbsence =
      address.membershipInterval === undefined &&
      previousRead?.membership === 'none' &&
      previousRead.membershipInterval === null;
    const refreshAbsence = enteredAbsence && options.allowEpisodeChange;
    // Keep the frozen review mounted until the new read either agrees or retires it.
    if (!options.confirmingAddition) {
      this.value = {
        ...this.value,
        selection: { address, read: { kind: 'loading' } },
      };
      this.emit();
    }
    let read: MemberSelectionRead;
    try {
      read = await this.source.readSelected({ ...address }, signal);
      // A receipt owns one budget, including provisional records. A save preflight
      // must agree immediately and cannot become a deferred command.
      if (read.kind === 'preparing' && this.value.addition !== address) {
        if (!options.confirmingAddition) {
          for (const delay of membershipDelays.slice(1)) {
            await nextVisibleRead(signal, delay);
            if (!this.admitted() || operation !== this.selectedOperation || pageOperation !== this.pageOperation)
              return null;
            read = await this.source.readSelected({ ...address }, signal);
            if (read.kind !== 'preparing') break;
          }
        }
        if (read.kind === 'preparing') read = { kind: 'unavailable' };
      }
    } catch {
      read = { kind: 'failed' };
    }
    if (
      !this.admitted() ||
      connection !== this.connection ||
      operation !== this.selectedOperation ||
      pageOperation !== this.pageOperation
    )
      return null;
    if (options.confirmingAddition && read.kind === 'ready') {
      if (
        previousRead &&
        read.realmId === address.realmId &&
        read.authority === address.authority &&
        read.identity.accountId === address.accountId &&
        read.identity.label === previousRead.identity.label &&
        read.identity.reference === previousRead.identity.reference &&
        read.identity.accountKind === previousRead.identity.accountKind &&
        read.membership === 'none' &&
        read.membershipInterval === null &&
        read.membershipEpisode === previousRead.membershipEpisode &&
        read.advice.add === 'available'
      )
        return read;
      read = { kind: 'changed' };
    }
    let currentRead = read;
    if (read.kind === 'denied') {
      this.rows.clear();
      this.value = { read: { kind: 'denied' }, address: { realmId: this.realmId, cursor: null }, selection: null };
    } else if (
      read.kind === 'ready' &&
      (read.authority !== address.authority ||
        read.realmId !== address.realmId ||
        read.identity.accountId !== address.accountId ||
        (address.membershipInterval !== undefined && read.membershipInterval !== address.membershipInterval) ||
        !read.membershipEpisode ||
        (address.membershipInterval !== undefined && read.membershipEpisode !== address.membershipInterval) ||
        (previousRead !== undefined &&
          read.membershipEpisode !== previousRead.membershipEpisode &&
          !(refreshAbsence && read.membership === 'current')) ||
        (read.membership === 'current' &&
          (!read.membershipInterval || read.membershipEpisode !== read.membershipInterval)) ||
        (read.membership === 'none' && read.membershipInterval !== null))
    ) {
      // Currentness changes require a replacement page and a fresh deliberate selection.
      this.rows.clear();
      stageWindowMove(this.navigation, 'reload', this.value.address, address.authority);
      this.value = { read: { kind: 'unavailable' }, address: this.value.address, selection: null };
      currentRead = { kind: 'unavailable' };
    } else if (read.kind === 'concealed' || read.kind === 'changed') {
      this.rows.clear();
      stageWindowMove(this.navigation, 'reload', this.value.address, address.authority);
      this.value = { read: { kind: 'unavailable' }, address: this.value.address, selection: { address, read } };
    } else {
      if (read.kind === 'ready' && (!read.identity.label || !read.identity.reference))
        currentRead = { kind: 'unavailable' };
      const transient =
        currentRead.kind === 'failed' || currentRead.kind === 'unavailable' || currentRead.kind === 'preparing';
      if (
        currentRead.kind === 'ready' &&
        currentRead.membership === 'current' &&
        this.value.addition?.accountId === address.accountId &&
        this.value.addition.authority === address.authority
      ) {
        // The displayed window predates the new member. Reread that coordinate on Back.
        stageWindowMove(this.navigation, 'reload', this.value.address, address.authority);
        const { addition: _, ...confirmed } = this.value;
        this.value = confirmed;
      }
      this.value = {
        ...this.value,
        selection: {
          address,
          read: currentRead,
          ...(transient && previousRead ? { previous: previousRead } : {}),
          ...(transient && refreshAbsence ? { refreshAbsence: true } : {}),
        },
      };
    }
    this.emit();
    return currentRead;
  }

  retrySelected = async () => {
    const selection = this.value.selection;
    if (
      !selection ||
      (selection.read.kind !== 'failed' && selection.read.kind !== 'unavailable' && selection.read.kind !== 'preparing')
    )
      return;
    await this.readSelected(selection.address, { allowEpisodeChange: !!selection.refreshAbsence });
  };

  /** Explicit status readback updates the exact selection without advancing the roster cursor. */
  refreshSelected = async () => {
    const selection = this.value.selection;
    if (!selection || selection.read.kind !== 'ready') return null;
    return this.readSelected(selection.address, { allowEpisodeChange: true });
  };

  private reviewedAbsence(intent: MemberAdditionIntent) {
    const { selection } = this.value;
    if (
      !this.admitted() ||
      selection?.read.kind !== 'ready' ||
      selection.address.realmId !== intent.realmId ||
      selection.address.accountId !== intent.accountId ||
      selection.address.authority !== intent.authority ||
      selection.address.membershipInterval !== undefined ||
      selection.read.membership !== 'none' ||
      selection.read.advice.add !== 'available' ||
      intent.membershipInterval !== null ||
      selection.read.membershipInterval !== null ||
      selection.read.membershipEpisode !== intent.membershipEpisode ||
      this.value.addition?.accountId === intent.accountId
    )
      return null;
    return selection.address;
  }

  /** A review may have stayed open across a change in identity or management permission. */
  confirmAddition = async (intent: MemberAdditionIntent) => {
    const address = this.reviewedAbsence(intent);
    if (!address) return false;
    const read = await this.readSelected(address, { confirmingAddition: true });
    return read?.kind === 'ready' && this.reviewedAbsence(intent) === address;
  };

  acceptAddition = (intent: MemberAdditionIntent) => {
    const address = this.reviewedAbsence(intent);
    if (!address) return;
    this.value = { ...this.value, addition: address };
    this.emit();
  };

  /** Send only the current review's membership episode. Keep its receipt through fresh roster reads. */
  submitRemoval = async (intent: MemberRemovalIntent): Promise<MemberRemovalResult | null> => {
    const { read, selection } = this.value;
    if (
      !this.admitted() ||
      this.removalInFlight ||
      !this.source.removeMember ||
      read.kind !== 'ready' ||
      read.page.authority !== intent.authority ||
      selection?.read.kind !== 'ready' ||
      selection.address.realmId !== intent.realmId ||
      selection.address.accountId !== intent.accountId ||
      selection.address.authority !== intent.authority ||
      selection.read.membership !== 'current' ||
      selection.read.membershipInterval !== intent.episode ||
      selection.read.membershipEpisode !== intent.episode ||
      selection.read.advice.remove !== 'available'
    )
      return null;

    const attempt = {};
    this.removalInFlight = attempt;
    this.value = { ...this.value, removing: true };
    this.emit();
    if (!this.admitted() || this.removalInFlight !== attempt) return null;
    let result: MemberRemovalResult;
    try {
      result = await this.source.removeMember(intent);
    } catch {
      result = { kind: 'unknown' };
    }
    if (!this.admitted() || this.removalInFlight !== attempt) return null;
    this.removalInFlight = undefined;
    const { removing: _, ...settled } = this.value;
    this.value = settled;
    if (
      result.kind === 'accepted' &&
      (result.receipt.realmId !== intent.realmId ||
        result.receipt.accountId !== intent.accountId ||
        result.receipt.episode !== intent.episode ||
        !result.receipt.workflowId)
    )
      result = { kind: 'unknown' };

    if (result.kind === 'denied') {
      this.denyRoster();
    } else if (result.kind === 'accepted' || result.kind === 'changed') {
      this.value = {
        ...this.value,
        removal:
          result.kind === 'accepted'
            ? { ...result, authority: intent.authority, status: 'pending' }
            : { kind: 'changed' },
      };
      await this.refreshAfterRemoval();
    } else {
      this.emit();
    }
    return result;
  };

  /** Confirm the approved account without leaving the manager's request queue. */
  checkApproval = async (accountId: string, signal: AbortSignal): Promise<'current' | 'pending' | 'unavailable'> => {
    if (this.value.selection) return 'unavailable';
    const status = await this.readMembership(accountId, signal);
    return status === 'none' ? 'pending' : status;
  };

  /** Read only current standing. Keep the frozen review and any unresolved command intact. */
  readMembership = async (
    accountId: string,
    signal: AbortSignal,
  ): Promise<'current' | 'none' | 'pending' | 'unavailable'> => {
    const { read, selection } = this.value;
    if (
      !this.admitted() ||
      read.kind !== 'ready' ||
      signal.aborted ||
      (selection && (selection.address.accountId !== accountId || selection.read.kind !== 'ready'))
    )
      return 'unavailable';
    const address = { realmId: this.realmId, accountId, authority: read.page.authority };
    const status = await this.source.readSelected(address, signal);
    if (signal.aborted || !this.admitted() || this.value.read !== read || this.value.selection !== selection)
      return 'unavailable';
    if (status.kind === 'denied' || (status.kind === 'ready' && status.authority !== address.authority)) {
      this.denyRoster();
      return 'unavailable';
    }
    if (selection && selection.read.kind === 'ready') {
      const previous = selection.read;
      if (
        status.kind === 'concealed' ||
        status.kind === 'changed' ||
        (status.kind === 'ready' &&
          (status.realmId !== address.realmId ||
            status.identity.accountId !== accountId ||
            previous.identity.reference !== status.identity.reference ||
            previous.identity.label !== status.identity.label ||
            previous.identity.accountKind !== status.identity.accountKind))
      ) {
        this.rows.clear();
        stageWindowMove(this.navigation, 'reload', this.value.address, address.authority);
        this.value = {
          read: { kind: 'unavailable' },
          address: this.value.address,
          selection: { address, read: status.kind === 'concealed' ? status : { kind: 'changed' } },
        };
        this.emit();
        return 'unavailable';
      }
      if (status.kind === 'ready' && status.membershipEpisode !== previous.membershipEpisode)
        stageWindowMove(this.navigation, 'reload', this.value.address, address.authority);
    }
    if (status.kind === 'preparing') return selection ? 'unavailable' : 'pending';
    if (
      status.kind !== 'ready' ||
      status.realmId !== address.realmId ||
      status.identity.accountId !== accountId ||
      !status.membershipEpisode
    )
      return 'unavailable';
    if (status.membership === 'current' && status.membershipEpisode === status.membershipInterval) return 'current';
    return (status.membership === 'pending' || status.membership === 'none') && status.membershipInterval === null
      ? status.membership
      : 'unavailable';
  };

  /** Only an admitted exact Account read can show that the reviewed episode ended. */
  checkRemoval = async () => {
    const { read, removal, selection } = this.value;
    if (
      !this.admitted() ||
      this.pageBusy ||
      selection ||
      read.kind !== 'ready' ||
      removal?.kind !== 'accepted' ||
      removal.status === 'checking' ||
      removal.status === 'ended'
    )
      return;
    // A new partition/key epoch changes the opaque episode even if the native interval is still current.
    if (read.page.authority !== removal.authority) {
      if (removal.status !== 'unavailable') {
        this.value = { ...this.value, removal: { ...removal, status: 'unavailable' } };
        this.emit();
      }
      return;
    }
    const address = {
      realmId: removal.receipt.realmId,
      accountId: removal.receipt.accountId,
      authority: removal.authority,
    };
    const checking = { ...removal, status: 'checking' } as const;
    this.value = { ...this.value, removal: checking };
    this.emit();
    if (!this.admitted() || this.value.removal !== checking) return;

    let statusRead: MemberSelectionRead;
    try {
      this.accountRead?.abort();
      this.accountRead = new AbortController();
      statusRead = await this.source.readSelected(address, this.accountRead.signal);
    } catch {
      statusRead = { kind: 'failed' };
    }
    if (!this.admitted() || this.value.removal !== checking) return;
    if (this.value.read !== read || this.value.selection) {
      this.value = { ...this.value, removal };
      this.emit();
      return;
    }
    if (statusRead.kind === 'denied') {
      this.denyRoster();
      return;
    }
    let status: 'unavailable' | 'pending' | 'ended' = statusRead.kind === 'preparing' ? 'pending' : 'unavailable';
    if (
      statusRead.kind === 'ready' &&
      statusRead.realmId === address.realmId &&
      statusRead.identity.accountId === address.accountId &&
      statusRead.authority === address.authority &&
      !!statusRead.membershipEpisode &&
      ((statusRead.membership === 'current' && statusRead.membershipInterval === statusRead.membershipEpisode) ||
        (statusRead.membership === 'none' && statusRead.membershipInterval === null))
    )
      status =
        statusRead.membership === 'current' && statusRead.membershipEpisode === removal.receipt.episode
          ? 'pending'
          : 'ended';
    this.value = { ...this.value, removal: { ...removal, status } };
    if (status === 'ended') await this.refreshAfterRemoval();
    else this.emit();
  };

  private refreshAfterRemoval() {
    return this.readPage(stageWindowMove(this.navigation, 'initial', { realmId: this.realmId, cursor: null }, null));
  }

  private denyRoster() {
    this.rows.clear();
    this.navigation = emptyWindowNavigation();
    this.value = { read: { kind: 'denied' }, address: { realmId: this.realmId, cursor: null }, selection: null };
    this.emit();
  }

  closeSelection = () => {
    if (!this.admitted() || this.removalInFlight) return;
    const move = this.navigation.staged;
    if (this.value.selection && move?.direction === 'reload') {
      void this.readPage(move);
      return;
    }
    this.selectedOperation++;
    this.accountRead?.abort();
    this.value = { ...this.value, selection: null };
    this.emit();
  };

  /** Focus restoration must use a still-disclosed row in this exact page and connection. */
  hasRow = (accountId: string) => this.admitted() && this.rows.has(accountId);
}
