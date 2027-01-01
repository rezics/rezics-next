import { withManagedReadDeadline } from './managed-read-deadline';
import { preferenceRetryDeadline, type SettingsAmbient } from './ports/ambient';
import type {
  ManagedWatch,
  NativeWatchProblem,
  StopWatchIntent,
  WatchActions,
  WatchCommand,
  WatchKind,
  WatchManagementIO,
  WatchPage,
  WatchViewer,
} from './watch-native';

export const watchPageLimit = 20;
export const watchPreviousLimit = 8;
export const watchCursorLimit = 4096;
export const watchPageByteLimit = 262_144;

export type WatchAddress = Readonly<{ kind: WatchKind; cursor: string | null }>;
export type WatchReturnReceipt = Readonly<{
  locator: Readonly<{ current: WatchAddress; previous: readonly WatchAddress[] }>;
  identity: Readonly<{ subscriptionId: string; kind: WatchKind; revision: number }>;
  focusRequested: boolean;
}>;

export type WatchReturnOutcome = 'restored' | 'missing' | 'changed' | 'withheld';

type ReadRequest = Readonly<{
  position?: number | null;
  kind: WatchKind;
  cursor: string | null;
  previousAfter: readonly WatchAddress[];
  previousOnStart?: readonly WatchAddress[];
  returnReceipt?: WatchReturnReceipt;
}>;

function validAddress(value: unknown, kind?: WatchKind): value is WatchAddress {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const address = value as Record<string, unknown>;
  return (
    Object.keys(address).length === 2 &&
    (address.kind === 'thread' || address.kind === 'publication') &&
    (kind === undefined || address.kind === kind) &&
    (address.cursor === null ||
      (typeof address.cursor === 'string' && address.cursor.length > 0 && address.cursor.length <= watchCursorLimit))
  );
}

function fitsPageBudget(page: WatchPage): boolean {
  try {
    const encoded = JSON.stringify(page);
    return typeof encoded === 'string' && new TextEncoder().encode(encoded).byteLength <= watchPageByteLimit;
  } catch {
    return false;
  }
}

/** Validate the small browser-history locator without admitting it as a row or command. */
export function isWatchReturnReceipt(value: unknown): value is WatchReturnReceipt {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const receipt = value as Record<string, unknown>;
  if (Object.keys(receipt).length !== 3 || typeof receipt.focusRequested !== 'boolean') return false;
  const locator = receipt.locator;
  const identity = receipt.identity;
  if (
    !locator ||
    typeof locator !== 'object' ||
    Array.isArray(locator) ||
    !identity ||
    typeof identity !== 'object' ||
    Array.isArray(identity)
  )
    return false;
  const location = locator as Record<string, unknown>;
  const selected = identity as Record<string, unknown>;
  if (
    Object.keys(location).length !== 2 ||
    !validAddress(location.current) ||
    !Array.isArray(location.previous) ||
    location.previous.length > watchPreviousLimit ||
    !location.previous.every((address) => validAddress(address, (location.current as WatchAddress).kind)) ||
    Object.keys(selected).length !== 3 ||
    typeof selected.subscriptionId !== 'string' ||
    selected.subscriptionId.length === 0 ||
    (selected.kind !== 'thread' && selected.kind !== 'publication') ||
    selected.kind !== (location.current as WatchAddress).kind ||
    !Number.isSafeInteger(selected.revision) ||
    (selected.revision as number) < 1
  )
    return false;
  try {
    // Keep the structured-clone payload finite even if an admitted native identifier is unusually large.
    const encoded = JSON.stringify(value);
    return typeof encoded === 'string' && new TextEncoder().encode(encoded).byteLength <= 65_536;
  } catch {
    return false;
  }
}

type WatchOwner = {
  subject: string;
  readCurrent(): boolean;
  credential(): string | null;
  subscribe(listener: () => void): () => void;
};
type WatchSequence = {
  remaining: WatchCommand[];
  current: () => boolean;
};

export type WatchState = Readonly<{
  position: number | null;
  kind: WatchKind;
  read: 'idle' | 'loading' | 'ready' | 'failed' | 'unavailable' | 'denied' | 'invalid_cursor';
  rows: readonly ManagedWatch[];
  cursor: string | null;
  next: string | null;
  previous: readonly WatchAddress[];
  viewer: WatchViewer | null;
  actions: WatchActions | null;
  readProblem: NativeWatchProblem | null;
  writeProblem: NativeWatchProblem | null;
  checkCurrent: boolean;
  readRetryAt: number;
  writeRetryAt: number;
  command: StopWatchIntent | null;
  batch: Readonly<{ total: number; attempted: number; confirmed: number }> | null;
  write:
    | 'idle'
    | 'sending'
    | 'uncertain'
    | 'rejected'
    | 'removed'
    | 'removed_current'
    | 'removed_original'
    | 'conflict'
    | 'denied';
  returnOutcome: WatchReturnOutcome | null;
  returnFocus: (WatchReturnReceipt & { outcome: WatchReturnOutcome }) | null;
  retired: boolean;
}>;
const initial: WatchState = {
  position: 1,
  kind: 'thread',
  read: 'idle',
  rows: [],
  cursor: null,
  next: null,
  previous: [],
  viewer: null,
  actions: null,
  readProblem: null,
  writeProblem: null,
  checkCurrent: false,
  readRetryAt: 0,
  writeRetryAt: 0,
  command: null,
  batch: null,
  write: 'idle',
  returnOutcome: null,
  returnFocus: null,
  retired: false,
};

// One response deadline survives a Watch view controller remount under the same installed Settings owner.
const watchWriteRetryAt = new WeakMap<object, number>();

function withholdChoiceTargets(rows: readonly ManagedWatch[]) {
  return rows.map((row) => (row.target?.scope ? { ...row, target: null } : row));
}

/** One bounded page and one original unresolved intent, scoped to the installed Settings observation. */
export class WatchController {
  private state: WatchState = initial;
  private listeners = new Set<() => void>();
  private generation = 0;
  private request: AbortController | undefined;
  private unsubscribe: (() => void) | undefined;
  private recovery: ReadRequest | undefined;
  private choiceVersion = 0;
  private choicesAllowed: boolean | undefined;
  private waitingForChoices = false;
  private readonly ownerScope: object;
  constructor(
    private io: WatchManagementIO,
    private owner: WatchOwner,
    private ambient: SettingsAmbient,
    ownerScope: object = owner,
  ) {
    this.ownerScope = ownerScope;
    const deadline = watchWriteRetryAt.get(ownerScope) ?? 0;
    if (deadline > this.ambient.now()) this.state = { ...initial, writeRetryAt: deadline };
    else watchWriteRetryAt.delete(ownerScope);
  }

  private writeWaitActive() {
    const now = this.ambient.now();
    const viewDeadline = this.state.writeRetryAt;
    const ownerDeadline = watchWriteRetryAt.get(this.ownerScope) ?? 0;
    return Math.max(viewDeadline > now ? viewDeadline : 0, ownerDeadline > now ? ownerDeadline : 0) > now;
  }

  private keepWriteWait(retryAfter?: string) {
    const now = this.ambient.now();
    const viewDeadline = this.state.writeRetryAt;
    const ownerDeadline = watchWriteRetryAt.get(this.ownerScope) ?? 0;
    const previous = Math.max(viewDeadline > now ? viewDeadline : 0, ownerDeadline > now ? ownerDeadline : 0);
    const deadline = Math.max(previous, preferenceRetryDeadline(retryAfter, now));
    if (deadline > now) watchWriteRetryAt.set(this.ownerScope, deadline);
    else watchWriteRetryAt.delete(this.ownerScope);
    return deadline;
  }

  // Removal belongs to the account. Only the display target depends on the private directory.
  observeChoices = (admitted: boolean) => {
    if (this.state.retired || admitted === this.choicesAllowed) return;
    this.choicesAllowed = admitted;
    if (!admitted) {
      this.choiceVersion++;
      this.waitingForChoices = false;
      if (!this.state.rows.some((row) => row.target?.scope)) return;
      this.update({
        rows: withholdChoiceTargets(this.state.rows),
        returnFocus: null,
        returnOutcome: null,
      });
    } else if (this.waitingForChoices && this.state.read === 'ready' && !this.state.command) {
      void this.refresh();
    }
  };

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<WatchState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private current() {
    if (!this.state.retired && !this.owner.readCurrent()) this.retire();
    return !this.state.retired;
  }
  mount = () => {
    this.unsubscribe ??= this.owner.subscribe(() => {
      this.current();
    });
    this.current();
  };
  retire = () => {
    if (this.state.retired) return;
    ++this.generation;
    this.request?.abort();
    this.recovery = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    // Neither private data nor an old account's recovery callback survives retirement.
    this.update({ ...initial, retired: true });
  };
  needsDecision = () => this.current() && this.state.command !== null;
  ownsPage = (page: WatchState) => this.current() && this.state === page && page.read === 'ready';
  canWrite = () => this.current() && !!this.owner.credential();
  canRemove = () => this.canWrite() && this.state.actions?.remove === 'available' && !this.writeWaitActive();
  canRetryOriginal = () =>
    this.canWrite() &&
    this.state.command !== null &&
    this.state.command.kind === this.state.kind &&
    this.state.write === 'uncertain' &&
    this.state.read === 'ready' &&
    this.state.actions?.remove === 'available' &&
    !this.writeWaitActive();

  refresh = () => {
    const request = this.recovery ?? {
      kind: this.state.kind,
      cursor: this.state.cursor,
      position: this.state.position,
      previousAfter: this.state.previous,
    };
    return this.load(request);
  };
  first = () => this.load({ kind: this.state.kind, cursor: null, previousAfter: [], previousOnStart: [] });
  next = () =>
    this.state.read === 'ready' && this.state.next !== null
      ? this.load({
          kind: this.state.kind,
          cursor: this.state.next,
          position: this.state.position === null ? null : this.state.position + 1,
          previousAfter: [...this.state.previous, { kind: this.state.kind, cursor: this.state.cursor }].slice(
            -watchPreviousLimit,
          ),
        })
      : Promise.resolve();
  previous = (distance = 1) => {
    if (!Number.isSafeInteger(distance) || distance < 1) return Promise.resolve();
    const address = this.state.previous.at(-distance);
    if (this.state.read !== 'ready' || !address || address.kind !== this.state.kind) return Promise.resolve();
    return this.load({
      kind: address.kind,
      cursor: address.cursor,
      position: this.state.position === null ? null : this.state.position - distance,
      previousAfter: this.state.previous.slice(0, -distance),
    });
  };

  captureReturn = (subscriptionId: string, focusRequested: boolean): WatchReturnReceipt | null => {
    if (!this.current() || this.state.read !== 'ready' || !this.state.viewer || !this.state.actions) return null;
    const row = this.state.rows.find(
      (candidate) => candidate.subscriptionId === subscriptionId && candidate.kind === this.state.kind,
    );
    if (!row?.target) return null;
    const receipt: WatchReturnReceipt = {
      locator: {
        current: { kind: this.state.kind, cursor: this.state.cursor },
        previous: this.state.previous.map((address) => ({ ...address })),
      },
      identity: { subscriptionId: row.subscriptionId, kind: row.kind, revision: row.revision },
      focusRequested,
    };
    return isWatchReturnReceipt(receipt) ? receipt : null;
  };

  returnTo = (receipt: WatchReturnReceipt) => {
    if (!isWatchReturnReceipt(receipt) || !this.current()) return Promise.resolve();
    return this.load({
      kind: receipt.locator.current.kind,
      cursor: receipt.locator.current.cursor,
      previousAfter: receipt.locator.previous,
      previousOnStart: receipt.locator.previous,
      returnReceipt: receipt,
    });
  };

  finishReturnFocus = () => {
    if (this.state.returnFocus) this.update({ returnFocus: null });
  };

  selectKind = (kind: WatchKind) => {
    if (!this.current() || this.state.command || this.state.kind === kind) return Promise.resolve();
    return this.load({ kind, cursor: null, previousAfter: [], previousOnStart: [] });
  };

  private validPage(page: WatchPage, kind: WatchKind) {
    return (
      fitsPageBudget(page) &&
      page.viewer.state === 'current' &&
      page.viewer.accountId === this.owner.subject &&
      (page.actions.remove === 'available' || page.actions.remove === 'denied') &&
      page.watches.length <= watchPageLimit &&
      new Set(page.watches.map((row) => row.subscriptionId)).size === page.watches.length &&
      page.watches.every(
        (row) =>
          row.kind === kind &&
          Number.isSafeInteger(row.revision) &&
          row.revision > 0 &&
          typeof row.createdAt === 'string' &&
          row.command.watchId === row.subscriptionId &&
          row.command.kind === row.kind &&
          row.command.expectedRevision === row.revision &&
          row.remove === page.actions.remove &&
          (row.target === null ||
            (typeof row.target.title === 'string' &&
              typeof row.target.href === 'string' &&
              row.target.href.startsWith('/') &&
              !row.target.href.startsWith('//'))),
      ) &&
      (page.next === null ||
        (typeof page.next === 'string' && page.next.length > 0 && page.next.length <= watchCursorLimit))
    );
  }
  private async load(request: ReadRequest) {
    if (
      !this.current() ||
      this.state.read === 'loading' ||
      this.state.write === 'sending' ||
      this.ambient.now() < this.state.readRetryAt
    )
      return;
    this.recovery = request;
    const choiceVersion = this.choicesAllowed === false ? undefined : this.choiceVersion;
    this.waitingForChoices = false;
    const generation = ++this.generation;
    this.request = new AbortController();
    const finished =
      !this.state.checkCurrent && !this.state.command && (this.state.batch || this.state.write.startsWith('removed'));
    // A failed refresh cannot lend its previous rows current read or command authority.
    this.update({
      read: 'loading',
      checkCurrent: false,
      ...(finished ? { batch: null, write: 'idle' as const, writeProblem: null } : {}),
      rows: [],
      cursor: request.cursor,
      next: null,
      ...(request.previousOnStart ? { previous: request.previousOnStart } : {}),
      kind: request.kind,
      viewer: null,
      actions: null,
      readProblem: null,
      returnOutcome: null,
      returnFocus: null,
    });
    try {
      const result = await withManagedReadDeadline(
        (signal) =>
          this.io.read({
            accountId: this.owner.subject,
            kind: request.kind,
            limit: watchPageLimit,
            cursor: request.cursor,
            signal,
          }),
        this.request.signal,
        this.ambient.timer,
      );
      if (!this.current() || generation !== this.generation) return;
      const next = result.kind === 'page' ? result.page.next : null;
      if (
        result.kind === 'page' &&
        this.validPage(result.page, request.kind) &&
        (next === null || (next !== request.cursor && !request.previousAfter.some((item) => item.cursor === next)))
      ) {
        const withheld =
          (!this.choicesAllowed || this.choiceVersion !== choiceVersion) &&
          result.page.watches.some((row) => row.target?.scope);
        this.waitingForChoices = withheld && this.choicesAllowed === undefined;
        const rows = withheld ? withholdChoiceTargets(result.page.watches) : result.page.watches;
        let returnOutcome: WatchReturnOutcome | null = null;
        let returnFocus: (WatchReturnReceipt & { outcome: WatchReturnOutcome }) | null = null;
        if (request.returnReceipt) {
          const { identity } = request.returnReceipt;
          const row = rows.find(
            (candidate) => candidate.subscriptionId === identity.subscriptionId && candidate.kind === identity.kind,
          );
          returnOutcome = !row
            ? 'missing'
            : row.revision !== identity.revision
              ? 'changed'
              : row.target === null
                ? 'withheld'
                : 'restored';
          returnFocus = { ...request.returnReceipt, outcome: returnOutcome };
        }
        this.recovery = undefined;
        this.update({
          read: 'ready',
          rows,
          next: result.page.next,
          previous: request.previousAfter,
          // A returned locator can lack the start of the trail. Never infer an absolute page from its length alone.
          position:
            request.cursor === null
              ? 1
              : (request.position ??
                (request.previousAfter[0]?.cursor === null ? request.previousAfter.length + 1 : null)),
          viewer: result.page.viewer,
          actions: result.page.actions,
          readProblem: null,
          readRetryAt: 0,
          returnOutcome,
          returnFocus,
        });
      } else if (result.kind === 'invalid_cursor' || result.kind === 'denied' || result.kind === 'unavailable') {
        this.update({
          read: result.kind,
          readProblem: result.problem,
          readRetryAt: preferenceRetryDeadline(result.problem.retryAfter, this.ambient.now()),
        });
      } else {
        this.update({ read: 'failed', readRetryAt: 0, readProblem: null });
      }
    } catch {
      if (this.current() && generation === this.generation)
        this.update({ read: 'failed', readRetryAt: 0, readProblem: null });
    }
  }

  stop = async (subscriptionId: string) => {
    const row = this.state.rows.find((candidate) => candidate.subscriptionId === subscriptionId);
    const credential = this.owner.credential();
    if (!this.canRemove() || this.state.read !== 'ready' || this.state.command || !row || !credential) return;
    const command = this.intent(row.command, credential);
    this.update({ command, batch: null, write: 'sending', returnOutcome: null, returnFocus: null });
    await this.send(command, false);
  };

  private intent(row: WatchCommand, credential: string): StopWatchIntent {
    return Object.freeze({
      accountId: this.owner.subject,
      watchId: row.watchId,
      kind: row.kind,
      expectedRevision: row.expectedRevision,
      idempotencyKey: this.ambient.id(),
      credential,
    });
  }

  stopSelected = async (page: WatchState, selected: readonly ManagedWatch[], current: () => boolean) => {
    const credential = this.owner.credential();
    if (
      !credential ||
      !this.canRemove() ||
      !current() ||
      page !== this.state ||
      page.command ||
      page.read !== 'ready' ||
      page.viewer?.accountId !== this.owner.subject ||
      !selected.length ||
      selected.length > page.rows.length
    )
      return;
    // Accept only this page's actual rows, in page order. Carry no disclosure into the continuation.
    const remaining = page.rows
      .filter((row) => selected.includes(row) && row.remove === 'available')
      .map((row) => ({ ...row.command }));
    if (remaining.length !== selected.length) return;
    const command = this.intent(remaining.shift()!, credential);
    this.update({
      command,
      batch: { total: selected.length, attempted: 1, confirmed: 0 },
      returnOutcome: null,
      returnFocus: null,
      write: 'sending',
      writeProblem: null,
    });
    await this.send(command, false, { remaining, current });
  };

  retryOriginal = async () => {
    if (!this.canRetryOriginal()) return;
    const command = this.state.command!;
    this.update({ write: 'sending', checkCurrent: false, returnOutcome: null, returnFocus: null });
    await this.send(command, true);
  };
  private async send(command: StopWatchIntent, replay: boolean, sequence?: WatchSequence): Promise<void> {
    if (!command.credential || !this.current()) return;
    try {
      // Bound waiting without claiming cancellation reversed a dispatched command.
      const result = await withManagedReadDeadline(
        () => this.io.stop(command, command.credential),
        undefined,
        this.ambient.timer,
      );
      if (!this.current() || this.state.command !== command) return;
      const writeRetryAt = this.keepWriteWait(result.kind === 'removed' ? undefined : result.problem.retryAfter);
      if (result.kind === 'removed') {
        const currentRevisionRemains = this.state.rows.some(
          (row) =>
            row.subscriptionId === command.watchId &&
            row.kind === command.kind &&
            row.revision !== command.expectedRevision,
        );
        const rows = this.state.rows.filter(
          (row) =>
            row.subscriptionId !== command.watchId ||
            row.kind !== command.kind ||
            row.revision !== command.expectedRevision,
        );
        const batch = this.state.batch;
        // Only a first-attempt receipt can advance the selection. Recovery never restarts the queue.
        const next = sequence?.remaining.shift();
        const advance =
          next &&
          batch &&
          sequence?.current() &&
          this.canRemove() &&
          this.owner.credential() === command.credential &&
          rows.some(
            (row) =>
              row.subscriptionId === next.watchId &&
              row.kind === next.kind &&
              row.revision === next.expectedRevision &&
              row.remove === 'available',
          );
        if (this.state.retired) return;
        const pending = next && advance ? this.intent(next, command.credential) : null;
        const settled = currentRevisionRemains
          ? 'removed_current'
          : replay && rows.length === this.state.rows.length
            ? 'removed_original'
            : 'removed';
        this.update({
          rows,
          command: pending,
          batch: batch
            ? { ...batch, confirmed: batch.confirmed + 1, attempted: batch.attempted + (pending ? 1 : 0) }
            : null,
          write: pending ? 'sending' : settled,
          writeProblem: null,
          writeRetryAt,
        });
        if (pending) return this.send(pending, false, sequence);
      } else if (result.kind === 'uncertain') {
        // The visible inventory can replace rows and current advice. Only a receipt resolves this command.
        this.update({ write: 'uncertain', writeProblem: result.problem, writeRetryAt, checkCurrent: !writeRetryAt });
      } else if (result.kind === 'denied') {
        this.update({
          command: replay ? command : null,
          write: replay ? 'uncertain' : 'denied',
          read: 'denied',
          rows: [],
          next: null,
          viewer: null,
          actions: null,
          readProblem: result.problem,
          writeProblem: result.problem,
          writeRetryAt,
        });
      } else if (replay) {
        this.update({
          command,
          write: 'uncertain',
          checkCurrent: result.kind === 'conflict' && !writeRetryAt,
          read: 'failed',
          rows: [],
          next: null,
          viewer: null,
          actions: null,
          readProblem: null,
          writeProblem: result.problem,
          writeRetryAt,
        });
      } else {
        this.update({
          command: null,
          write: result.kind,
          checkCurrent: result.kind === 'conflict' && !writeRetryAt,
          read: 'failed',
          rows: [],
          next: null,
          viewer: null,
          actions: null,
          writeProblem: result.problem,
          writeRetryAt,
        });
      }
    } catch {
      if (this.current() && this.state.command === command)
        this.update({
          write: 'uncertain',
          checkCurrent: true,
          writeProblem: { status: null, code: null },
          writeRetryAt: 0,
        });
    }
  }
}
