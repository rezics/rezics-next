import { routeOf } from '../route/contract.ts';

export type PaymentProfileProviderScope = Readonly<{
  buyerAccountId: string;
  providerNamespace: string;
  livemode: false;
  profileRevision: string;
  firstAttemptAt: string;
}>;

export type PaymentProfileCustomerAddress = PaymentProfileProviderScope & Readonly<{ customerId: string }>;
export type PaymentProfileSetup = PaymentProfileProviderScope &
  Readonly<{ customerId: string; setupAttemptId: string; onSessionReuse: true }>;

export type PaymentProfileMethodAddress = PaymentProfileProviderScope &
  Readonly<{ customerId: string; paymentMethodId: string }>;
export type PaymentProfileSetupObservation =
  | { setupIntentId: string; status: 'pending'; clientSecret: string }
  | { setupIntentId: string; status: 'succeeded'; paymentMethodId: string }
  | { setupIntentId: string; status: 'canceled' };
export type PaymentProfileMethodObservation =
  | { status: 'attached'; brand: string; last4: string; expMonth: number; expYear: number }
  | { status: 'detached' };

export interface StripePaymentProfilePort {
  createPaymentProfileCustomer(scope: PaymentProfileProviderScope): Promise<{ customerId: string }>;
  findPaymentProfileCustomer(scope: PaymentProfileProviderScope): Promise<{ customerId: string } | null>;
  deletePaymentProfileCustomer(input: PaymentProfileCustomerAddress): Promise<void>;
  createPaymentProfileSetup(input: PaymentProfileSetup): Promise<{ setupIntentId: string; clientSecret: string }>;
  observePaymentProfileSetup(
    input: PaymentProfileSetup & Readonly<{ setupIntentId: string }>,
  ): Promise<PaymentProfileSetupObservation>;
  observePaymentProfileMethod(input: PaymentProfileMethodAddress): Promise<PaymentProfileMethodObservation>;
  detachPaymentProfileMethod(input: PaymentProfileMethodAddress & Readonly<{ removeAttemptId: string }>): Promise<void>;
}

const customerPattern = /^cus_[A-Za-z0-9]{1,120}$/;
const setupPattern = /^seti_[A-Za-z0-9]{1,120}$/;
const methodPattern = /^pm_[A-Za-z0-9]{1,120}$/;
const maxRetryMs = 23 * 60 * 60 * 1000;

export function admitPaymentProfileProviderScope(
  provider: Readonly<{ namespace?: string; testOnly: boolean; managedPayments: boolean }>,
  scope: PaymentProfileProviderScope,
): void {
  const buyerRoute = routeOf(scope.buyerAccountId);
  if (
    provider.testOnly !== true ||
    provider.managedPayments ||
    scope.livemode !== false ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(scope.providerNamespace) ||
    scope.providerNamespace !== provider.namespace ||
    buyerRoute === null ||
    routeOf(scope.profileRevision) !== buyerRoute
  )
    throw new TypeError('Payment profile provider scope is unavailable');
}

function admittedRetryWindow(firstAttemptAt: string, now: Date): void {
  const first = new Date(firstAttemptAt);
  const elapsed = Number(now) - Number(first);
  if (!Number.isFinite(elapsed) || first.toISOString() !== firstAttemptAt || elapsed < 0 || elapsed >= maxRetryMs)
    throw new TypeError('Payment profile provider attempt is outside its replay window');
}

function scopeMetadata(scope: PaymentProfileProviderScope) {
  return { rezics_profile_revision: scope.profileRevision, rezics_profile_namespace: scope.providerNamespace };
}

export function paymentProfileCustomerSearch(scope: PaymentProfileProviderScope) {
  // Stripe customer search is eventually consistent. A miss does not prove creation never happened.
  return {
    query: Object.entries(scopeMetadata(scope))
      .map(([key, value]) => `metadata['${key}']:'${value}'`)
      .join(' AND '),
    limit: 2,
  };
}

export function paymentProfileCustomerLocator(input: PaymentProfileCustomerAddress): string {
  if (!customerPattern.test(input.customerId)) throw new TypeError('Payment profile customer reference is unavailable');
  return input.customerId;
}

export function paymentProfileDeletedCustomer(
  input: PaymentProfileCustomerAddress,
  value: { id: string; object: 'customer'; deleted?: unknown },
): boolean {
  if (value.id !== paymentProfileCustomerLocator(input) || value.object !== 'customer')
    throw new TypeError('Payment profile customer evidence is unavailable');
  return value.deleted === true;
}

/** Invoke only for a durably recorded native attempt, and never retry after the window. */
export function paymentProfileCustomerRequest(scope: PaymentProfileProviderScope, now: Date) {
  admittedRetryWindow(scope.firstAttemptAt, now);
  return {
    params: { metadata: scopeMetadata(scope) },
    idempotencyKey: `payment-profile:customer:${scope.providerNamespace}:${scope.profileRevision}`,
  };
}

export function paymentProfileCustomerResult(
  scope: PaymentProfileProviderScope,
  value: { id?: unknown; object?: unknown; livemode?: unknown; metadata?: Record<string, unknown> | null },
) {
  const metadata = scopeMetadata(scope);
  if (
    typeof value.id !== 'string' ||
    !customerPattern.test(value.id) ||
    value.object !== 'customer' ||
    value.livemode !== false ||
    value.metadata?.rezics_profile_revision !== metadata.rezics_profile_revision ||
    value.metadata?.rezics_profile_namespace !== metadata.rezics_profile_namespace
  )
    throw new TypeError('Payment profile customer evidence is unavailable');
  return { customerId: value.id };
}

function setupMetadata(input: PaymentProfileSetup) {
  if (
    input.onSessionReuse !== true ||
    routeOf(input.setupAttemptId) === null ||
    routeOf(input.setupAttemptId) !== routeOf(input.buyerAccountId) ||
    !customerPattern.test(input.customerId)
  )
    throw new TypeError('Payment profile setup terms are unavailable');
  return { ...scopeMetadata(input), rezics_setup_attempt: input.setupAttemptId };
}

// This settings flow uses Stripe-hosted card fields and verifies card summaries.
export function paymentProfileSetupRequest(input: PaymentProfileSetup, now: Date) {
  admittedRetryWindow(input.firstAttemptAt, now);
  return {
    params: {
      customer: input.customerId,
      usage: 'on_session' as const,
      payment_method_types: ['card'],
      metadata: setupMetadata(input),
    },
    idempotencyKey: `payment-profile:setup:${input.providerNamespace}:${input.setupAttemptId}`,
  };
}

export function paymentProfileSetupResult(
  input: PaymentProfileSetup,
  value: {
    id?: unknown;
    object?: unknown;
    livemode?: unknown;
    customer?: unknown;
    usage?: unknown;
    payment_method_types?: readonly unknown[];
    metadata?: Record<string, unknown> | null;
  },
): string {
  const metadata = setupMetadata(input);
  if (
    typeof value.id !== 'string' ||
    !setupPattern.test(value.id) ||
    value.object !== 'setup_intent' ||
    value.livemode !== false ||
    value.customer !== input.customerId ||
    value.usage !== 'on_session' ||
    value.payment_method_types?.length !== 1 ||
    value.payment_method_types[0] !== 'card' ||
    value.metadata?.rezics_profile_revision !== metadata.rezics_profile_revision ||
    value.metadata?.rezics_profile_namespace !== metadata.rezics_profile_namespace ||
    value.metadata?.rezics_setup_attempt !== metadata.rezics_setup_attempt
  )
    throw new TypeError('Payment profile setup evidence is unavailable');
  return value.id;
}

export function paymentProfileSetupLocator(input: PaymentProfileSetup & { setupIntentId: string }): string {
  setupMetadata(input);
  if (!setupPattern.test(input.setupIntentId)) throw new TypeError('Payment profile setup reference is unavailable');
  return input.setupIntentId;
}

export function paymentProfileSetupSecret(id: string, secret: string | null): string {
  if (!secret || !secret.startsWith(`${id}_secret_`) || !/^[A-Za-z0-9_]{15,256}$/.test(secret))
    throw new TypeError('Payment profile setup handoff is unavailable');
  return secret;
}

export function paymentProfileSucceededMethod(value: unknown): string {
  if (typeof value !== 'string' || !methodPattern.test(value))
    throw new TypeError('Payment profile setup method evidence is unavailable');
  return value;
}

export function paymentProfileMethodLocator(input: PaymentProfileMethodAddress): string {
  if (!customerPattern.test(input.customerId) || !methodPattern.test(input.paymentMethodId))
    throw new TypeError('Payment profile method reference is unavailable');
  return input.paymentMethodId;
}

export type PaymentProfileMethodEvidence = {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  customer?: unknown;
  type?: unknown;
  card?: { brand: string; last4: string; exp_month: number; exp_year: number } | null;
};

export function paymentProfileMethodAttachment(
  input: PaymentProfileMethodAddress,
  value: PaymentProfileMethodEvidence,
): 'attached' | 'detached' {
  if (
    value.id !== paymentProfileMethodLocator(input) ||
    value.object !== 'payment_method' ||
    value.livemode !== false ||
    value.type !== 'card' ||
    (value.customer !== null && value.customer !== input.customerId)
  )
    throw new TypeError('Payment profile method evidence is unavailable');
  return value.customer === null ? 'detached' : 'attached';
}

export function paymentProfileMethodResult(
  input: PaymentProfileMethodAddress,
  value: PaymentProfileMethodEvidence,
): PaymentProfileMethodObservation {
  const status = paymentProfileMethodAttachment(input, value);
  if (status === 'detached') return { status };

  // Stripe allow_redisplay controls Checkout/Elements selection. Settings display uses native consent.
  const card = value.card;
  if (
    !card ||
    !/^[a-z0-9_]{1,24}$/.test(card.brand) ||
    !/^\d{4}$/.test(card.last4) ||
    !Number.isInteger(card.exp_month) ||
    card.exp_month < 1 ||
    card.exp_month > 12 ||
    !Number.isInteger(card.exp_year) ||
    card.exp_year < 2000 ||
    card.exp_year > 9999
  )
    throw new TypeError('Payment profile card summary is unavailable');
  return { status, brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year };
}

export function paymentProfileDetachRequest(input: PaymentProfileMethodAddress & { removeAttemptId: string }) {
  const id = paymentProfileMethodLocator(input);
  if (routeOf(input.removeAttemptId) !== routeOf(input.buyerAccountId))
    throw new TypeError('Payment profile removal attempt is unavailable');
  return { id, idempotencyKey: `payment-profile:detach:${input.providerNamespace}:${input.removeAttemptId}` };
}
