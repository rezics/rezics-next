export type PaymentProfileProviderScope = Readonly<{
    buyerAccountId: string;
    providerNamespace: string;
    livemode: false;
    profileRevision: string;
    firstAttemptAt: string;
}>;
export type PaymentProfileCustomerAddress = PaymentProfileProviderScope & Readonly<{
    customerId: string;
}>;
export type PaymentProfileSetup = PaymentProfileProviderScope & Readonly<{
    customerId: string;
    setupAttemptId: string;
    onSessionReuse: true;
}>;
export type PaymentProfileMethodAddress = PaymentProfileProviderScope & Readonly<{
    customerId: string;
    paymentMethodId: string;
}>;
export type PaymentProfileSetupObservation = {
    setupIntentId: string;
    status: 'pending';
    clientSecret: string;
} | {
    setupIntentId: string;
    status: 'succeeded';
    paymentMethodId: string;
} | {
    setupIntentId: string;
    status: 'canceled';
};
export type PaymentProfileMethodObservation = {
    status: 'attached';
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
} | {
    status: 'detached';
};
export interface StripePaymentProfilePort {
    createPaymentProfileCustomer(scope: PaymentProfileProviderScope): Promise<{
        customerId: string;
    }>;
    findPaymentProfileCustomer(scope: PaymentProfileProviderScope): Promise<{
        customerId: string;
    } | null>;
    deletePaymentProfileCustomer(input: PaymentProfileCustomerAddress): Promise<void>;
    createPaymentProfileSetup(input: PaymentProfileSetup): Promise<{
        setupIntentId: string;
        clientSecret: string;
    }>;
    observePaymentProfileSetup(input: PaymentProfileSetup & Readonly<{
        setupIntentId: string;
    }>): Promise<PaymentProfileSetupObservation>;
    observePaymentProfileMethod(input: PaymentProfileMethodAddress): Promise<PaymentProfileMethodObservation>;
    detachPaymentProfileMethod(input: PaymentProfileMethodAddress & Readonly<{
        removeAttemptId: string;
    }>): Promise<void>;
}
export declare function admitPaymentProfileProviderScope(provider: Readonly<{
    namespace?: string;
    testOnly: boolean;
    managedPayments: boolean;
}>, scope: PaymentProfileProviderScope): void;
export declare function paymentProfileCustomerSearch(scope: PaymentProfileProviderScope): {
    query: string;
    limit: number;
};
export declare function paymentProfileCustomerLocator(input: PaymentProfileCustomerAddress): string;
export declare function paymentProfileDeletedCustomer(input: PaymentProfileCustomerAddress, value: {
    id: string;
    object: 'customer';
    deleted?: unknown;
}): boolean;
/** Invoke only for a durably recorded native attempt, and never retry after the window. */
export declare function paymentProfileCustomerRequest(scope: PaymentProfileProviderScope, now: Date): {
    params: {
        metadata: {
            rezics_profile_revision: string;
            rezics_profile_namespace: string;
        };
    };
    idempotencyKey: string;
};
export declare function paymentProfileCustomerResult(scope: PaymentProfileProviderScope, value: {
    id?: unknown;
    object?: unknown;
    livemode?: unknown;
    metadata?: Record<string, unknown> | null;
}): {
    customerId: string;
};
export declare function paymentProfileSetupRequest(input: PaymentProfileSetup, now: Date): {
    params: {
        customer: string;
        usage: 'on_session';
        payment_method_types: string[];
        metadata: {
            rezics_profile_revision: string;
            rezics_profile_namespace: string;
            rezics_setup_attempt: string;
        };
    };
    idempotencyKey: string;
};
export declare function paymentProfileSetupResult(input: PaymentProfileSetup, value: {
    id?: unknown;
    object?: unknown;
    livemode?: unknown;
    customer?: unknown;
    usage?: unknown;
    payment_method_types?: readonly unknown[];
    metadata?: Record<string, unknown> | null;
}): string;
export declare function paymentProfileSetupLocator(input: PaymentProfileSetup & {
    setupIntentId: string;
}): string;
export declare function paymentProfileSetupSecret(id: string, secret: string | null): string;
export declare function paymentProfileSucceededMethod(value: unknown): string;
export declare function paymentProfileMethodLocator(input: PaymentProfileMethodAddress): string;
export type PaymentProfileMethodEvidence = {
    id?: unknown;
    object?: unknown;
    livemode?: unknown;
    customer?: unknown;
    type?: unknown;
    card?: {
        brand: string;
        last4: string;
        exp_month: number;
        exp_year: number;
    } | null;
};
export declare function paymentProfileMethodAttachment(input: PaymentProfileMethodAddress, value: PaymentProfileMethodEvidence): 'attached' | 'detached';
export declare function paymentProfileMethodResult(input: PaymentProfileMethodAddress, value: PaymentProfileMethodEvidence): PaymentProfileMethodObservation;
export declare function paymentProfileDetachRequest(input: PaymentProfileMethodAddress & {
    removeAttemptId: string;
}): {
    id: string;
    idempotencyKey: string;
};
