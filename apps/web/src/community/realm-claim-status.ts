import { validateRealmClaimInput, validateRealmClaimRead, type RealmClaimSnapshot } from './realm-claim';
import type { RealmClaimCallerLifetime } from './realm-claim-caller-lifetime';

type RealmClaimStatusIdentity = Readonly<{
  realmId: string;
  requestId: string;
  orphanedAt: string;
  requestedAt: string;
  currentEpisode: boolean;
}>;

/** Declared requester DTO. The original native reader owns identity and episode decisions. */
export type RealmClaimStatus = RealmClaimStatusIdentity &
  (
    | Readonly<{ state: 'pending'; approvedAt: null }>
    | Readonly<{ state: 'approved'; approvedAt: string }>
    | Readonly<{ state: 'withdrawn'; approvedAt: null; withdrawnAt: string }>
  );
export type RealmClaimStatusInput = { realmId: string; requestId?: string };
export type RealmClaimStatusRead =
  | { kind: 'ready'; claimRequest: RealmClaimStatus | null; realmTitle?: string; source: RealmClaimSnapshot }
  | { kind: 'signed-out' | 'denied' | 'closed' | 'unavailable' };
export type RealmClaimWithdrawalInput = Readonly<{ realmId: string; requestId: string; idempotencyKey: string }>;
export type RealmClaimWithdrawalReceipt = Readonly<{
  realmId: string;
  requestId: string;
  state: 'withdrawn';
  orphanedAt: string;
  requestedAt: string;
  withdrawnAt: string;
}>;
export type RealmClaimWithdrawalResult =
  | { kind: 'withdrawn'; receipt: RealmClaimWithdrawalReceipt }
  | { kind: 'signed-out' | 'denied' | 'closed' | 'conflict' | 'unavailable' };
export type RealmClaimStatusAdapter = {
  read: (input: RealmClaimStatusInput) => Promise<RealmClaimStatusRead>;
  withdraw?: (input: RealmClaimWithdrawalInput) => Promise<RealmClaimWithdrawalResult>;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function validateRealmClaimStatusRead(input: RealmClaimStatusInput): RealmClaimStatusInput {
  const { realmId } = validateRealmClaimRead(input);
  if (input.requestId !== undefined && (typeof input.requestId !== 'string' || !uuid.test(input.requestId)))
    throw new Error('Invalid Realm claim request reference');
  return { realmId, ...(input.requestId !== undefined ? { requestId: input.requestId.toLowerCase() } : {}) };
}

export function validateRealmClaimWithdrawal(input: RealmClaimWithdrawalInput): RealmClaimWithdrawalInput {
  const { realmId, idempotencyKey } = validateRealmClaimInput(input);
  const { requestId } = validateRealmClaimStatusRead(input);
  if (!requestId) throw new Error('Invalid Realm claim withdrawal');
  return { realmId, requestId, idempotencyKey };
}

export function realmClaimStatusResponse(value: unknown, input: RealmClaimStatusInput) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 1 || !('claimRequest' in value))
    return undefined;
  const row = value.claimRequest;
  if (row === null) return input.requestId === undefined ? null : undefined;
  if (!row || typeof row !== 'object') return undefined;
  const fields = ['realmId', 'requestId', 'state', 'orphanedAt', 'requestedAt', 'approvedAt', 'currentEpisode'];
  const fact = row as Record<string, unknown>;
  if (fact.state === 'withdrawn') fields.push('withdrawnAt');
  if (
    Object.keys(row).length !== fields.length ||
    Object.keys(row).some((key) => !fields.includes(key)) ||
    fact.realmId !== input.realmId ||
    typeof fact.requestId !== 'string' ||
    !uuid.test(fact.requestId) ||
    (input.requestId !== undefined && fact.requestId !== input.requestId) ||
    (fact.state !== 'pending' && fact.state !== 'approved' && fact.state !== 'withdrawn') ||
    !date(fact.orphanedAt) ||
    !date(fact.requestedAt) ||
    (fact.state === 'approved' ? !date(fact.approvedAt) : fact.approvedAt !== null) ||
    (fact.state === 'withdrawn' && !date(fact.withdrawnAt)) ||
    typeof fact.currentEpisode !== 'boolean' ||
    (input.requestId === undefined && !fact.currentEpisode)
  )
    return undefined;
  return row as RealmClaimStatus;
}

export function realmClaimWithdrawalReceipt(value: unknown, input: RealmClaimWithdrawalInput) {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const fields = ['realmId', 'requestId', 'state', 'orphanedAt', 'requestedAt', 'withdrawnAt'];
  if (
    Object.keys(row).length !== fields.length ||
    Object.keys(row).some((key) => !fields.includes(key)) ||
    row.realmId !== input.realmId ||
    row.requestId !== input.requestId ||
    row.state !== 'withdrawn' ||
    !date(row.orphanedAt) ||
    typeof row.requestedAt !== 'string' ||
    typeof row.withdrawnAt !== 'string' ||
    !(Date.parse(row.withdrawnAt) >= Date.parse(row.requestedAt))
  )
    return null;
  return value as RealmClaimWithdrawalReceipt;
}

type WithdrawalIntent = Readonly<{
  input: RealmClaimWithdrawalInput;
  orphanedAt: string;
  requestedAt: string;
}>;
type StatusPage = {
  read: RealmClaimStatusRead;
  busy: boolean;
  intent: WithdrawalIntent | null;
  outcome: 'idle' | 'confirming' | 'sending' | 'uncertain' | 'withdrawn' | 'conflict';
};

export function createRealmClaimStatus(
  input: RealmClaimStatusInput,
  initial: RealmClaimStatusRead,
  adapter: RealmClaimStatusAdapter,
  lifetime?: RealmClaimCallerLifetime,
  key = () => crypto.randomUUID(),
) {
  const unavailable: RealmClaimStatusRead = { kind: 'unavailable' };
  function current(read: RealmClaimStatusRead): RealmClaimStatusRead {
    if (
      read.kind === 'ready' &&
      (read.source.realmId !== input.realmId ||
        realmClaimStatusResponse({ claimRequest: read.claimRequest }, input) === undefined)
    )
      return unavailable;
    return read;
  }
  const initialRead = current(initial);
  const hiddenState: StatusPage = { read: unavailable, busy: false, intent: null, outcome: 'idle' };
  let state: StatusPage = { ...hiddenState, read: initialRead };
  let generation = 0;
  let disconnected = false;
  const listeners = new Set<() => void>();
  function update(change: Partial<StatusPage>) {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  }
  function callerCurrent() {
    return !disconnected && (!lifetime || lifetime.current());
  }
  const start = () => {
    const version = ++generation;
    const callerTicket = lifetime?.ticket() ?? 0;
    return () => callerCurrent() && generation === version && (!lifetime || lifetime.owns(callerTicket));
  };
  async function refresh() {
    if (state.busy || state.outcome === 'confirming' || !callerCurrent()) return;
    const owns = start();
    // The same visit keeps its receipt while checking. A settled refusal or retirement clears it.
    update({ busy: true });
    let read: RealmClaimStatusRead;
    try {
      if (!owns()) return;
      read = current(await adapter.read(input));
    } catch {
      read = unavailable;
    }
    if (!owns()) return;
    const receipt = read.kind === 'ready' ? read.claimRequest : null;
    if (read.kind === 'denied' || read.kind === 'signed-out' || read.kind === 'closed') {
      update({ read, busy: false, intent: null, outcome: 'idle' });
    } else if (state.outcome === 'withdrawn' && receipt?.state !== 'withdrawn') {
      update({ read: unavailable, busy: false });
    } else if (state.outcome === 'uncertain' && receipt && (receipt.state !== 'pending' || !receipt.currentEpisode)) {
      update({
        read,
        busy: false,
        intent: null,
        outcome: receipt.state === 'withdrawn' ? 'withdrawn' : 'conflict',
      });
    } else update({ read, busy: false });
  }
  async function send() {
    const { intent, outcome, busy } = state;
    const withdraw = adapter.withdraw;
    if (!withdraw || !intent || busy || (outcome !== 'confirming' && outcome !== 'uncertain') || !callerCurrent())
      return;
    const owns = start();
    update({ outcome: 'sending', busy: true });
    let result: RealmClaimWithdrawalResult;
    try {
      if (!owns()) return;
      result = await withdraw(intent.input);
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!owns()) return;
    if (result.kind === 'withdrawn') {
      const receipt = realmClaimWithdrawalReceipt(result.receipt, intent.input);
      if (!receipt || receipt.orphanedAt !== intent.orphanedAt || receipt.requestedAt !== intent.requestedAt)
        result = { kind: 'unavailable' };
    }
    if (result.kind === 'unavailable') {
      update({ read: unavailable, busy: false, outcome: 'uncertain' });
      return;
    }
    if (result.kind === 'withdrawn' || result.kind === 'conflict') {
      update({ read: unavailable, busy: false, intent: null, outcome: result.kind });
      await refresh();
      return;
    }
    update({ read: { kind: result.kind }, busy: false, intent: null, outcome: 'idle' });
  }
  return {
    getSnapshot: () => (callerCurrent() ? state : hiddenState),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observe(read: RealmClaimStatusRead) {
      if (!callerCurrent() || state.intent) return;
      generation++;
      update({ read: current(read), busy: false });
    },
    refresh,
    prepareWithdrawal() {
      const { read, busy, intent } = state;
      const receipt = read.kind === 'ready' ? read.claimRequest : null;
      if (
        !callerCurrent() ||
        !adapter.withdraw ||
        !input.requestId ||
        busy ||
        intent ||
        state.outcome === 'withdrawn' ||
        receipt?.state !== 'pending' ||
        !receipt.currentEpisode
      )
        return;
      update({
        outcome: 'confirming',
        intent: Object.freeze({
          input: Object.freeze({ realmId: input.realmId, requestId: input.requestId, idempotencyKey: key() }),
          orphanedAt: receipt.orphanedAt,
          requestedAt: receipt.requestedAt,
        }),
      });
    },
    cancelWithdrawal() {
      if (callerCurrent() && state.outcome === 'confirming') update({ intent: null, outcome: 'idle' });
    },
    send,
    disconnect() {
      disconnected = true;
      generation++;
      if (!lifetime) state = { ...hiddenState, read: initialRead };
      else if (state.busy) update({ busy: false, outcome: state.outcome === 'sending' ? 'uncertain' : state.outcome });
      for (const listener of listeners) listener();
    },
    reconnect() {
      disconnected = false;
    },
  };
}
