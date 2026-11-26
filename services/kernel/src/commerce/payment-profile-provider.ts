import { routeOf } from '../route/contract.ts';

export type PaymentProfileProviderScope = Readonly<{
  buyerAccountId: string;
  providerNamespace: string;
  livemode: false;
  profileRevision: string;
  firstAttemptAt: string;
}>;

type PaymentProfileSetup = PaymentProfileProviderScope &
  Readonly<{ customerId: string; setupAttemptId: string; onSessionReuse: true }>;

export interface StripePaymentProfilePort {
  createPaymentProfileCustomer(scope: PaymentProfileProviderScope): Promise<{ customerId: string }>;
  createPaymentProfileSetup(input: PaymentProfileSetup): Promise<{ setupIntentId: string; clientSecret: string }>;
  observePaymentProfileSetup(
    input: PaymentProfileSetup & Readonly<{ setupIntentId: string }>,
  ): Promise<{ setupIntentId: string; status: 'pending' | 'succeeded' | 'canceled' }>;
}

const customerPattern = /^cus_[A-Za-z0-9]{1,120}$/;
const setupPattern = /^seti_[A-Za-z0-9]{1,120}$/;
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
  value: { id?: unknown; livemode?: unknown; metadata?: Record<string, unknown> | null },
) {
  const metadata = scopeMetadata(scope);
  if (
    typeof value.id !== 'string' ||
    !customerPattern.test(value.id) ||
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

export function paymentProfileSetupRequest(input: PaymentProfileSetup, now: Date) {
  admittedRetryWindow(input.firstAttemptAt, now);
  return {
    params: {
      customer: input.customerId,
      usage: 'on_session' as const,
      automatic_payment_methods: { enabled: true },
      metadata: setupMetadata(input),
    },
    idempotencyKey: `payment-profile:setup:${input.providerNamespace}:${input.setupAttemptId}`,
  };
}

export function paymentProfileSetupResult(
  input: PaymentProfileSetup,
  value: {
    id?: unknown;
    livemode?: unknown;
    customer?: unknown;
    usage?: unknown;
    metadata?: Record<string, unknown> | null;
  },
): string {
  const metadata = setupMetadata(input);
  if (
    typeof value.id !== 'string' ||
    !setupPattern.test(value.id) ||
    value.livemode !== false ||
    value.customer !== input.customerId ||
    value.usage !== 'on_session' ||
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
