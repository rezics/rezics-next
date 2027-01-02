import type { KernelClient } from '@rezics/client';
import type { RealmClaimCallerLifetime } from './realm-claim-caller-lifetime';

type ReviewMethod = ReturnType<KernelClient['realms']>['claimRequests']['get'];
export type NativeRealmClaimReviewPage = NonNullable<Awaited<ReturnType<ReviewMethod>>['data']>;
export type RealmClaimReviewInspection = NonNullable<NativeRealmClaimReviewPage['selectedRequest']>;
type NativeRequest = NativeRealmClaimReviewPage['claimRequests'][number];
/** Old source factories may still supply the bounded queue. Missing advice never enables a command. */
export type RealmClaimReviewRequest = Omit<NativeRequest, 'claimant' | 'approvalAdvice'> &
  Partial<Pick<NativeRequest, 'claimant' | 'approvalAdvice'>>;
export type RealmClaimReviewPage = Omit<
  NativeRealmClaimReviewPage,
  'claimRequests' | 'selectedRequest' | 'realmPresentation'
> & {
  claimRequests: RealmClaimReviewRequest[];
  selectedRequest?: NativeRealmClaimReviewPage['selectedRequest'];
  realmPresentation?: NativeRealmClaimReviewPage['realmPresentation'];
};
export type RealmClaimReviewInput = { realmId: string; cursor?: string; inspectRequestId?: string };
type ApprovalMethod = ReturnType<ReturnType<KernelClient['realms']>['claimRequests']>['$approve']['post'];
export type RealmClaimApprovalReceipt = NonNullable<Awaited<ReturnType<ApprovalMethod>>['data']>['claim'];
type RealmClaimReviewReadValue =
  | { kind: 'ready'; page: RealmClaimReviewPage }
  | { kind: 'denied' | 'signed-out' | 'closed' | 'unavailable' | 'invalid-cursor' | 'stale-cursor' };
export type RealmClaimReviewRead = RealmClaimReviewReadValue & {
  /** Private route-loader binding; the response DTO and native reader do not include these fields. */
  callerRealmId?: string;
  callerSessionSourceId?: number;
  callerSessionSubject?: string;
  callerSessionDataUpdateCount?: number;
  callerSessionDataUpdatedAt?: number;
};
export type RealmClaimReviewLoaderRead = RealmClaimReviewRead;
export type RealmClaimApprovalInput = { realmId: string; requestId: string; idempotencyKey: string };
export type RealmClaimApprovalResult =
  | { kind: 'approved'; claim: RealmClaimApprovalReceipt }
  | { kind: 'conflict' | 'denied' | 'signed-out' | 'closed' | 'unavailable' };
export type RealmClaimReviewAdapter = {
  read: (input: RealmClaimReviewInput) => Promise<RealmClaimReviewRead>;
  approve: (input: RealmClaimApprovalInput) => Promise<RealmClaimApprovalResult>;
};
export type RealmClaimReviewState = {
  followUp?: boolean;
  read: RealmClaimReviewRead;
  cursor: string | undefined;
  intent:
    | (RealmClaimApprovalInput & { source: RealmClaimReviewRequest; observation: RealmClaimReviewInspection })
    | null;
  receipt: RealmClaimApprovalReceipt | null;
  inspection: RealmClaimReviewInspection | null;
  recoveryReady: boolean;
  outcome: 'idle' | 'confirming' | 'sending' | 'uncertain' | 'conflict' | 'refused' | 'approved';
  busy: boolean;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const closed = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function validateRealmClaimReviewRead(input: RealmClaimReviewInput) {
  if (
    typeof input?.realmId !== 'string' ||
    !uuid.test(input.realmId) ||
    (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 4096)) ||
    (input.inspectRequestId !== undefined && !uuid.test(input.inspectRequestId))
  )
    throw new Error('Invalid Realm claim review read');
  return {
    realmId: input.realmId.toLowerCase(),
    ...(input.cursor ? { cursor: input.cursor } : {}),
    ...(input.inspectRequestId !== undefined ? { inspectRequestId: input.inspectRequestId.toLowerCase() } : {}),
  };
}
export function validateRealmClaimApproval(input: RealmClaimApprovalInput): RealmClaimApprovalInput {
  if (!uuid.test(input?.requestId) || !uuid.test(input?.idempotencyKey))
    throw new Error('Invalid Realm claim approval');
  return { ...validateRealmClaimReviewRead(input), requestId: input.requestId, idempotencyKey: input.idempotencyKey };
}

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
function claimant(value: unknown): boolean {
  return (
    record(value) &&
    closed(value, ['label', 'href']) &&
    text(value.label, 4096) &&
    (value.href === null || (text(value.href, 4096) && /^\/@[^/\\?#]+$/.test(value.href)))
  );
}
function advice(value: unknown, realmId: string, requestId: string): boolean {
  return (
    record(value) &&
    closed(value, ['method', 'destination', 'requiredAction', 'requiredHeader']) &&
    value.method === 'POST' &&
    value.destination === `/v1/realms/${realmId}/claimRequests/${requestId}:approve` &&
    value.requiredAction === 'realm:approve_claim' &&
    value.requiredHeader === 'Idempotency-Key'
  );
}
const requestFields = [
  'realmId',
  'requestId',
  'claimantAccountId',
  'state',
  'orphanedAt',
  'claimEligibleAt',
  'requestedAt',
];
function pending(value: unknown, realmId: string, native: boolean): value is RealmClaimReviewRequest {
  if (!record(value)) return false;
  const enriched = Object.hasOwn(value, 'claimant') || Object.hasOwn(value, 'approvalAdvice');
  return (
    closed(value, [...requestFields, ...(enriched || native ? ['claimant', 'approvalAdvice'] : [])]) &&
    value.realmId === realmId &&
    typeof value.requestId === 'string' &&
    uuid.test(value.requestId) &&
    typeof value.claimantAccountId === 'string' &&
    uuid.test(value.claimantAccountId) &&
    value.state === 'pending' &&
    date(value.orphanedAt) &&
    date(value.claimEligibleAt) &&
    date(value.requestedAt) &&
    ((!enriched && !native) || (claimant(value.claimant) && advice(value.approvalAdvice, realmId, value.requestId)))
  );
}
function inspection(value: unknown, realmId: string): boolean {
  if (value === null) return true;
  if (!record(value)) return false;
  if (value.state === 'approved')
    return (
      closed(value, ['requestId', 'state', 'orphanedAt', 'requestedAt', 'approvedAt', 'currentEpisode']) &&
      typeof value.requestId === 'string' &&
      uuid.test(value.requestId) &&
      date(value.orphanedAt) &&
      date(value.requestedAt) &&
      date(value.approvedAt) &&
      value.currentEpisode === false
    );
  const { currentEpisode, ...row } = value;
  return (
    closed(value, [
      ...requestFields.filter((field) => field !== 'realmId'),
      'claimant',
      'approvalAdvice',
      'currentEpisode',
    ]) &&
    currentEpisode === true &&
    pending({ realmId, ...row }, realmId, true)
  );
}
/** Fail closed at the native boundary; old queue factories remain display-only. */
export function realmClaimReviewPage(value: unknown, realmId: string, native = false): RealmClaimReviewPage | null {
  if (!record(value)) return null;
  const enriched = Object.hasOwn(value, 'selectedRequest') || Object.hasOwn(value, 'realmPresentation');
  if (
    !closed(value, [
      'claimRequests',
      'next',
      ...(enriched || native ? ['selectedRequest', 'realmPresentation'] : []),
    ]) ||
    !Array.isArray(value.claimRequests) ||
    value.claimRequests.length > 20 ||
    !(value.next === null || (text(value.next, 4096) && value.next.length > 0))
  )
    return null;
  const seen = new Set<string>();
  for (const row of value.claimRequests) {
    if (!pending(row, realmId, native || enriched) || seen.has(row.requestId)) return null;
    seen.add(row.requestId);
  }
  if (enriched || native) {
    if (!inspection(value.selectedRequest, realmId) || !record(value.realmPresentation)) return null;
    const context = value.realmPresentation;
    if (
      !(context.state === 'unavailable' && closed(context, ['state'])) &&
      !(
        context.state === 'available' &&
        closed(context, ['state', 'name', 'description']) &&
        text(context.name, 1024) &&
        text(context.description, 4096)
      )
    )
      return null;
  }
  return value as RealmClaimReviewPage;
}

export function realmClaimApprovalReceipt(
  value: unknown,
  input: RealmClaimApprovalInput,
): RealmClaimApprovalReceipt | null {
  if (!record(value) || !closed(value, ['claim']) || !record(value.claim)) return null;
  const claim = value.claim;
  if (
    !closed(claim, ['realmId', 'requestId', 'claimantAccountId', 'state', 'orphanedAt', 'approvedAt']) ||
    claim.realmId !== input.realmId ||
    claim.requestId !== input.requestId ||
    typeof claim.claimantAccountId !== 'string' ||
    !uuid.test(claim.claimantAccountId) ||
    claim.state !== 'owned' ||
    !date(claim.orphanedAt) ||
    !date(claim.approvedAt)
  )
    return null;
  return claim as RealmClaimApprovalReceipt;
}

const sameSource = (a: RealmClaimReviewRequest, b: RealmClaimReviewRequest) =>
  requestFields.every((key) => a[key as keyof RealmClaimReviewRequest] === b[key as keyof RealmClaimReviewRequest]);

/** A single visible native page and one deliberate intent. No role or clock supplies authority. */
export function createRealmClaimReview(
  realmId: string,
  initial: RealmClaimReviewRead,
  adapter: RealmClaimReviewAdapter,
  key: () => string = () => crypto.randomUUID(),
  lifetime?: RealmClaimCallerLifetime,
) {
  function safe(read: RealmClaimReviewRead): RealmClaimReviewRead {
    if (read.kind !== 'ready') return { kind: read.kind };
    const page = realmClaimReviewPage(read.page, realmId);
    return page ? { kind: 'ready', page } : { kind: 'unavailable' };
  }
  let state: RealmClaimReviewState = {
    read: safe(initial),
    cursor: undefined,
    intent: null,
    receipt: null,
    inspection: null,
    recoveryReady: false,
    outcome: 'idle',
    busy: false,
  };
  const listeners = new Set<() => void>();
  let operationGeneration = 0;
  let disconnected = false;
  const hiddenState: RealmClaimReviewState = {
    read: { kind: 'unavailable' },
    cursor: undefined,
    intent: null,
    receipt: null,
    inspection: null,
    recoveryReady: false,
    outcome: 'refused',
    busy: false,
  };
  function update(change: Partial<RealmClaimReviewState>) {
    state = { ...state, followUp: false, ...change };
    listeners.forEach((listener) => listener());
  }
  type Ticket = { operation: number; caller: number };
  function begin(): Ticket | null {
    if (disconnected || (lifetime && !lifetime.current())) return null;
    return { operation: ++operationGeneration, caller: lifetime?.ticket() ?? 0 };
  }
  function owns(ticket: Ticket): boolean {
    return !disconnected && operationGeneration === ticket.operation && (!lifetime || lifetime.owns(ticket.caller));
  }
  async function load(
    cursor: string | undefined,
    ticket: Ticket,
    inspectRequestId?: string,
  ): Promise<RealmClaimReviewRead | null> {
    if (!owns(ticket)) return null;
    try {
      const read = await adapter.read({
        realmId,
        ...(cursor !== undefined ? { cursor } : {}),
        ...(inspectRequestId ? { inspectRequestId } : {}),
      });
      return owns(ticket) ? safe(read) : null;
    } catch {
      return owns(ticket) ? { kind: 'unavailable' } : null;
    }
  }
  async function readQueue(cursor: string | undefined, ticket: Ticket) {
    // After approval the Realm can already be owned. The same GET needs the exact request
    // to admit terminal readback under the reviewer's current permission.
    const read = await load(cursor, ticket, state.receipt?.requestId);
    if (!read || !owns(ticket)) return;
    if (state.receipt && (read.kind === 'denied' || read.kind === 'signed-out' || read.kind === 'closed')) {
      update({ read, busy: false, receipt: null, intent: null, outcome: 'refused' });
      return;
    }
    update({
      read,
      cursor,
      busy: false,
      ...(state.outcome === 'conflict' && read.kind === 'ready' ? { intent: null } : {}),
      ...(state.outcome === 'confirming' ? { intent: null, outcome: 'idle' as const } : {}),
    });
  }
  async function readPage(cursor: string | undefined, initialLoad = false) {
    if (state.busy || state.outcome === 'uncertain' || state.outcome === 'sending') return;
    const ticket = begin();
    if (!ticket) return;
    update(initialLoad ? { busy: true, read: { kind: 'unavailable' } } : { busy: true });
    await readQueue(cursor, ticket);
  }
  async function refresh() {
    await readPage(state.cursor);
  }
  async function send(ticket: Ticket, intent = state.intent) {
    if (!owns(ticket) || !intent || state.busy) return;
    update({ busy: true, outcome: 'sending', read: { kind: 'unavailable' }, recoveryReady: false, inspection: null });
    let result: RealmClaimApprovalResult;
    try {
      if (!owns(ticket)) return;
      result = await adapter.approve({
        realmId: intent.realmId,
        requestId: intent.requestId,
        idempotencyKey: intent.idempotencyKey,
      });
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!owns(ticket)) return;
    const receipt = result.kind === 'approved' ? realmClaimApprovalReceipt({ claim: result.claim }, intent) : null;
    if (
      result.kind === 'approved' &&
      (!receipt ||
        receipt.claimantAccountId !== intent.source.claimantAccountId ||
        receipt.orphanedAt !== intent.source.orphanedAt)
    )
      result = { kind: 'unavailable' };
    if (result.kind === 'approved' && receipt) {
      update({ receipt: Object.freeze({ ...receipt }), cursor: undefined, outcome: 'approved' });
      await readQueue(undefined, ticket);
    } else if (result.kind === 'unavailable') {
      update({ outcome: 'uncertain', busy: false, followUp: true });
    } else if (result.kind === 'conflict') {
      update({ outcome: 'conflict', busy: false, followUp: true });
    } else {
      update({
        read: { kind: result.kind === 'approved' ? 'unavailable' : result.kind },
        outcome: 'refused',
        busy: false,
      });
    }
  }
  return {
    getSnapshot: () => {
      if (disconnected || (lifetime && !lifetime.current())) return hiddenState;
      return state;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    loadInitial: () => readPage(undefined, true),
    async next() {
      if (
        state.busy ||
        state.intent ||
        (state.outcome !== 'idle' && state.outcome !== 'conflict') ||
        state.read.kind !== 'ready' ||
        !state.read.page.next
      )
        return;
      await readPage(state.read.page.next);
    },
    async retryPage() {
      if (state.read.kind !== 'unavailable' || state.outcome === 'uncertain') return;
      await readPage(state.cursor);
    },
    async restart() {
      const later =
        state.read.kind === 'ready' &&
        state.cursor &&
        (state.outcome === 'idle' || state.outcome === 'conflict') &&
        !state.intent;
      if (
        (!later && !['unavailable', 'invalid-cursor', 'stale-cursor'].includes(state.read.kind)) ||
        state.outcome === 'uncertain'
      )
        return;
      await readPage(undefined);
    },
    async prepare(requestId: string) {
      if (
        state.busy ||
        state.intent ||
        (state.outcome !== 'idle' && state.outcome !== 'conflict') ||
        state.read.kind !== 'ready'
      )
        return;
      const ticket = begin();
      if (!ticket) return;
      const source = state.read.page.claimRequests.find((row) => row.requestId === requestId);
      if (!source?.approvalAdvice || !source.claimant) return;
      const stateBeforeSelection = state.read;
      update({ busy: true });
      const read = await load(undefined, ticket, requestId);
      if (!read || !owns(ticket)) return;
      const selected = read.kind === 'ready' ? read.page.selectedRequest : null;
      const current = selected?.state === 'pending' && selected.currentEpisode ? { realmId, ...selected } : null;
      if (current && sameSource(source, current)) {
        // Bind the exact admitted observation, not a matching row in the queue page.
        const { currentEpisode: _episode, ...request } = current;
        const frozenSource = Object.freeze({
          ...request,
          claimant: Object.freeze({ ...request.claimant }),
          approvalAdvice: Object.freeze({ ...request.approvalAdvice }),
        });
        update({
          read: stateBeforeSelection,
          busy: false,
          outcome: 'confirming',
          intent: Object.freeze({
            realmId,
            requestId,
            idempotencyKey: key(),
            source: frozenSource,
            observation: Object.freeze({
              ...selected!,
              claimant: frozenSource.claimant,
              approvalAdvice: frozenSource.approvalAdvice,
            }),
          }),
        });
      } else
        update({
          read: read.kind === 'ready' && state.cursor ? { kind: 'unavailable' } : read,
          followUp: read.kind === 'ready' && !!state.cursor,
          busy: false,
          outcome: read.kind === 'ready' ? 'conflict' : 'refused',
        });
    },
    cancel() {
      if (lifetime && !lifetime.current()) return;
      if (!state.busy && state.outcome === 'confirming') update({ intent: null, outcome: 'idle' });
    },
    async confirm() {
      if (state.outcome !== 'confirming') return;
      const ticket = begin();
      if (ticket) await send(ticket);
    },
    async inspectOriginal() {
      if (state.busy || state.outcome !== 'uncertain' || !state.intent) return;
      const ticket = begin();
      if (!ticket) return;
      const original = state.intent;
      update({ busy: true, recoveryReady: false, inspection: null, read: { kind: 'unavailable' } });
      const read = await load(undefined, ticket, original.requestId);
      if (!read || !owns(ticket)) return;
      const selected = read.kind === 'ready' ? read.page.selectedRequest : null;
      const matches =
        !!selected &&
        selected.requestId === original.requestId &&
        selected.orphanedAt === original.source.orphanedAt &&
        selected.requestedAt === original.source.requestedAt &&
        (selected.state === 'approved' || sameSource(original.source, { realmId, ...selected }));
      update({
        read: read.kind === 'ready' ? { kind: 'unavailable' } : read,
        busy: false,
        inspection: matches ? selected! : null,
        recoveryReady: read.kind === 'ready',
      });
    },
    async retry() {
      if (state.busy || state.outcome !== 'uncertain' || !state.intent || !state.recoveryReady) return;
      const ticket = begin();
      if (ticket) await send(ticket, state.intent);
    },
    reviewCurrent() {
      if (lifetime && !lifetime.current()) return;
      if (!state.busy && state.read.kind === 'ready' && ['approved', 'conflict', 'refused'].includes(state.outcome))
        update({ intent: null, receipt: null, inspection: null, recoveryReady: false, outcome: 'idle' });
    },
    disconnect() {
      disconnected = true;
      // Strict Mode reconnects an untouched mount synchronously. Hide it immediately,
      // but discard its one-use loader page only if the disconnect lasts beyond replay.
      const untouched = operationGeneration === 0;
      operationGeneration++;
      if (untouched) {
        queueMicrotask(() => {
          if (disconnected) state = hiddenState;
        });
      } else state = hiddenState;
      listeners.forEach((listener) => listener());
    },
    reconnect() {
      if (!disconnected) return;
      disconnected = false;
      listeners.forEach((listener) => listener());
    },
  };
}
