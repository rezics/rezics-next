import { createHash } from 'node:crypto';
import { routeOf } from '../route/contract.ts';
import { workBuyoutAcquisitionKey, type WorkBuyoutScope } from './work-buyout.ts';

export type SubscriptionIntent = Readonly<{
  subscriptionId: string;
  buyerAccountId: string;
  creatorAccountId: string;
  scope: WorkBuyoutScope;
  offerRevision: string;
  consentRevision: string;
  providerNamespace: string;
  livemode: boolean;
  currency: string;
  unitVersion: string;
  amountMinor: number;
  cadence: 'month' | 'year';
}>;

export type SubscriptionPeriod = Readonly<{ startsAt: string; endsAt: string }>;

export type SubscriptionPeriodAttempt = Readonly<{
  terms: SubscriptionIntent;
  period: SubscriptionPeriod;
  kind: 'initial' | 'renewal';
}>;

export type SubscriptionState = Readonly<{
  terms: SubscriptionIntent;
  /** Closed by default: null denotes no affirmative recurring authorization. */
  renewalConsent: string | null;
  /** Exact admitted attempt awaiting settlement. Cancelling future renewal does not remove it. */
  pending: SubscriptionPeriodAttempt | null;
  /** Latest settled period; refund or dispute leaves its exact bounds intact. */
  latest:
    | (SubscriptionPeriod & { kind: SubscriptionPeriodAttempt['kind']; movementId: string; usable: boolean })
    | null;
}>;

type SubscriptionAdmission = Readonly<{
  state: SubscriptionState;
  attempt: SubscriptionPeriodAttempt;
}>;

export type ScheduledSubscriptionRenewal = Readonly<{
  terms: SubscriptionIntent;
  startsAt: string;
}>;

export type SubscriptionRenewalReservation = Readonly<{
  attempt: SubscriptionPeriodAttempt;
  providerKey: string;
}>;

type ScopeObserverInput = {
  buyerAccountId: string;
  scope: WorkBuyoutScope;
  now: string;
};

function utc(value: string): number | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : null;
}

function acquisitionKey(scope: WorkBuyoutScope) {
  try {
    return workBuyoutAcquisitionKey(scope);
  } catch {
    return null;
  }
}

function validTerms(value: SubscriptionIntent): boolean {
  return (
    [
      value.subscriptionId,
      value.buyerAccountId,
      value.creatorAccountId,
      value.offerRevision,
      value.consentRevision,
      value.providerNamespace,
      value.unitVersion,
    ].every((part) => typeof part === 'string' && part.length > 0) &&
    acquisitionKey(value.scope) !== null &&
    value.buyerAccountId !== value.creatorAccountId &&
    typeof value.livemode === 'boolean' &&
    /^[a-z]{3}$/.test(value.currency) &&
    Number.isSafeInteger(value.amountMinor) &&
    value.amountMinor > 0 &&
    (value.cadence === 'month' || value.cadence === 'year')
  );
}

function sameTerms(a: SubscriptionIntent, b: SubscriptionIntent): boolean {
  return (
    validTerms(a) &&
    validTerms(b) &&
    a.subscriptionId === b.subscriptionId &&
    a.buyerAccountId === b.buyerAccountId &&
    a.creatorAccountId === b.creatorAccountId &&
    acquisitionKey(a.scope) === acquisitionKey(b.scope) &&
    a.offerRevision === b.offerRevision &&
    a.consentRevision === b.consentRevision &&
    a.providerNamespace === b.providerNamespace &&
    a.livemode === b.livemode &&
    a.currency === b.currency &&
    a.unitVersion === b.unitVersion &&
    a.amountMinor === b.amountMinor &&
    a.cadence === b.cadence
  );
}

/** UTC anniversary, clamped to the last day of the target month. */
function periodEnds(start: number, cadence: SubscriptionIntent['cadence']): number {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (cadence === 'month' ? 1 : 12) + 1, 0);
  end.setUTCDate(Math.min(day, end.getUTCDate()));
  return end.getTime();
}

function validPeriod(period: SubscriptionPeriod, cadence: SubscriptionIntent['cadence']): boolean {
  const begin = utc(period.startsAt);
  const end = utc(period.endsAt);
  return begin !== null && end !== null && end === periodEnds(begin, cadence);
}

function captureAttempt(
  kind: SubscriptionPeriodAttempt['kind'],
  terms: SubscriptionIntent,
  { startsAt, endsAt }: SubscriptionPeriod,
): SubscriptionPeriodAttempt {
  return Object.freeze({
    kind,
    terms: Object.freeze({ ...terms, scope: Object.freeze({ ...terms.scope }) }),
    period: Object.freeze({ startsAt, endsAt }),
  });
}

/** Capture fresh buyer consent before the native owner persists an initial purchase attempt. */
export function prepareInitialSubscription(
  terms: SubscriptionIntent,
  period: SubscriptionPeriod,
  consent: Readonly<{ revision: string; allowRenewal: boolean }>,
  now: string,
): SubscriptionAdmission | null {
  if (
    !validTerms(terms) ||
    consent.revision !== terms.consentRevision ||
    typeof consent.allowRenewal !== 'boolean' ||
    utc(now) === null ||
    period.startsAt !== now ||
    !validPeriod(period, terms.cadence)
  )
    return null;

  const attempt = captureAttempt('initial', terms, period);
  return {
    state: {
      terms: attempt.terms,
      renewalConsent: consent.allowRenewal ? consent.revision : null,
      pending: attempt,
      latest: null,
    },
    attempt,
  };
}

/**
 * Prepare only from a current private buyer-home observation. The owning native command must lock the
 * state and persist the returned state with the exact attempt before dispatch; preparing is not a write.
 * No caller can infer or restore renewal consent from an existing order, saved card, or paid period.
 */
export function prepareSubscriptionRenewal(
  state: SubscriptionState,
  requested: SubscriptionIntent,
  period: SubscriptionPeriod,
  now: string,
): SubscriptionAdmission | null {
  const observedAt = utc(now);
  if (
    !sameTerms(state.terms, requested) ||
    state.renewalConsent !== requested.consentRevision ||
    state.pending !== null ||
    !state.latest?.usable ||
    !validPeriod(state.latest, requested.cadence) ||
    !validPeriod(period, requested.cadence) ||
    period.startsAt !== state.latest.endsAt ||
    observedAt === null ||
    observedAt < utc(period.startsAt)! ||
    observedAt >= utc(period.endsAt)!
  )
    return null;
  const attempt = captureAttempt('renewal', state.terms, period);
  return { state: { ...state, pending: attempt }, attempt };
}

function privateRenewalTerms(terms: SubscriptionIntent): boolean {
  const route = routeOf(terms.buyerAccountId);
  return (
    terms.livemode === false &&
    route !== null &&
    routeOf(terms.subscriptionId) === route &&
    routeOf(terms.creatorAccountId) !== null
  );
}

function renewalProviderKey(attempt: SubscriptionPeriodAttempt): string {
  const { terms, period } = attempt;
  // One provider key per subscription period, even if a changed operand is mistakenly retried.
  const slot = [
    terms.providerNamespace,
    terms.livemode,
    terms.buyerAccountId,
    terms.subscriptionId,
    period.startsAt,
  ];
  return `work-renewal-v1:${createHash('sha256').update(JSON.stringify(slot)).digest('hex')}`;
}

/** Plan one named test period from the original captured terms and current consent.
 * Scheduler operands come from the buyer home's retained authorization.
 * The buyer-home owner must persist the state and reservation together before any dispatch.
 */
export function prepareScheduledSubscriptionRenewal(
  state: SubscriptionState,
  scheduled: ScheduledSubscriptionRenewal,
  now: string,
): Readonly<{ state: SubscriptionState; reservation: SubscriptionRenewalReservation }> | null {
  if (!privateRenewalTerms(scheduled.terms) || state.latest?.endsAt !== scheduled.startsAt) return null;
  const start = utc(scheduled.startsAt);
  if (start === null) return null;
  const end = periodEnds(start, state.terms.cadence);
  if (!Number.isFinite(end)) return null;
  const prepared = prepareSubscriptionRenewal(
    state,
    scheduled.terms,
    { startsAt: scheduled.startsAt, endsAt: new Date(end).toISOString() },
    now,
  );
  if (!prepared) return null;
  return {
    state: prepared.state,
    reservation: Object.freeze({ attempt: prepared.attempt, providerKey: renewalProviderKey(prepared.attempt) }),
  };
}

/** Recover a previously persisted reservation for reconciliation. Current consent and
 * time are irrelevant to matching the original attempt and grant no new dispatch.
 */
export function recoverScheduledSubscriptionRenewal(
  scheduled: ScheduledSubscriptionRenewal,
  retained: SubscriptionRenewalReservation,
): (SubscriptionRenewalReservation & Readonly<{ kind: 'reconcile' }>) | null {
  const { attempt, providerKey } = retained;
  if (
    attempt.kind !== 'renewal' ||
    !privateRenewalTerms(attempt.terms) ||
    !sameTerms(attempt.terms, scheduled.terms) ||
    attempt.period.startsAt !== scheduled.startsAt ||
    !validPeriod(attempt.period, attempt.terms.cadence) ||
    providerKey !== renewalProviderKey(attempt)
  )
    return null;
  return Object.freeze({
    kind: 'reconcile',
    attempt: captureAttempt('renewal', attempt.terms, attempt.period),
    providerKey,
  });
}

export function cancelSubscriptionRenewal(state: SubscriptionState): SubscriptionState {
  return state.renewalConsent === null ? state : { ...state, renewalConsent: null };
}

export type SubscriptionSettlement = SubscriptionPeriodAttempt &
  Readonly<{
    movementId: string;
    outcome: 'paid' | 'refunded' | 'disputed';
  }>;

type SettlementResult = { kind: 'rejected' | 'replay' } | { kind: 'updated'; state: SubscriptionState };

/**
 * Only normalized provider evidence replayed against the persisted original attempt is admissible.
 * Dispatch, durable movement deduplication and all writes belong to a native buyer-home transaction.
 * A paid, already admitted attempt can reconcile after cancellation; it never restores renewal.
 */
export function applySubscriptionSettlement(
  state: SubscriptionState,
  attempt: SubscriptionPeriodAttempt,
  evidence: SubscriptionSettlement,
): SettlementResult {
  if (
    !sameTerms(state.terms, attempt.terms) ||
    !sameTerms(attempt.terms, evidence.terms) ||
    !validPeriod(attempt.period, state.terms.cadence) ||
    (attempt.kind !== 'initial' && attempt.kind !== 'renewal') ||
    attempt.kind !== evidence.kind ||
    attempt.period.startsAt !== evidence.period.startsAt ||
    attempt.period.endsAt !== evidence.period.endsAt ||
    typeof evidence.movementId !== 'string' ||
    !evidence.movementId ||
    !['paid', 'refunded', 'disputed'].includes(evidence.outcome)
  )
    return { kind: 'rejected' };

  const latest = state.latest;
  if (latest?.movementId === evidence.movementId) {
    if (
      latest.kind !== attempt.kind ||
      latest.startsAt !== attempt.period.startsAt ||
      latest.endsAt !== attempt.period.endsAt
    )
      return { kind: 'rejected' };
    // Late payment duplicates must not resurrect a revoked period.
    if (evidence.outcome === 'paid' || !latest.usable) return { kind: 'replay' };
    return { kind: 'updated', state: { ...state, latest: { ...latest, usable: false } } };
  }
  const pending = state.pending;
  if (
    !pending ||
    !sameTerms(pending.terms, attempt.terms) ||
    pending.kind !== attempt.kind ||
    pending.period.startsAt !== attempt.period.startsAt ||
    pending.period.endsAt !== attempt.period.endsAt ||
    (state.latest
      ? attempt.kind !== 'renewal' || attempt.period.startsAt !== state.latest.endsAt
      : attempt.kind !== 'initial') ||
    evidence.outcome !== 'paid'
  )
    return { kind: 'rejected' };

  return {
    kind: 'updated',
    state: {
      ...state,
      pending: null,
      latest: { ...pending.period, kind: pending.kind, movementId: evidence.movementId, usable: true },
    },
  };
}

/** Payment facts only: publication, source currentness and final reader authorization remain separate. */
export function workCommerceReadBasis(
  request: ScopeObserverInput,
  buyout: Readonly<{ buyerAccountId: string; scope: WorkBuyoutScope; active: boolean }> | null,
  subscription: SubscriptionState | null,
): 'buyout' | 'subscription' | 'none' {
  const scope = acquisitionKey(request.scope);
  if (!request.buyerAccountId || scope === null) return 'none';
  if (buyout?.active && buyout.buyerAccountId === request.buyerAccountId && acquisitionKey(buyout.scope) === scope)
    return 'buyout';

  const now = utc(request.now);
  if (
    subscription?.latest?.usable &&
    now !== null &&
    validTerms(subscription.terms) &&
    subscription.terms.buyerAccountId === request.buyerAccountId &&
    acquisitionKey(subscription.terms.scope) === scope &&
    validPeriod(subscription.latest, subscription.terms.cadence) &&
    now >= utc(subscription.latest.startsAt)! &&
    now < utc(subscription.latest.endsAt)!
  )
    return 'subscription';

  return 'none';
}
