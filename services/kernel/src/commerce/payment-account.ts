/** Provider-managed identity observed on the buyer's native home, never supplied by a browser. */
export type PaymentAccountObservation = Readonly<{
  buyerAccountId: string;
  providerNamespace: string;
  livemode: boolean;
  profileRevision: string;
  customerId: string;
  state: 'ready' | 'pending' | 'retired';
  onSessionReuse: boolean;
}>;

export type CheckoutPaymentAccount = Readonly<{
  buyerAccountId: string;
  providerNamespace: string;
  livemode: boolean;
  profileRevision: string;
  customerId: string;
}>;

export type PaymentAccountSelection =
  | { kind: 'without-saved-method' }
  | { kind: 'unavailable' }
  | { kind: 'captured'; binding: CheckoutPaymentAccount };

/**
 * Select at first admission only, from a fresh authenticated owner observation.
 * Persist the resulting binding with the order attempt before provider I/O. A replay
 * must use the original binding, not call selection with a newer profile.
 */
export function selectCheckoutPaymentAccount(
  input: Readonly<{
    buyerAccountId: string;
    providerNamespace: string;
    livemode: boolean;
    expectedProfileRevision?: string;
  }>,
  observation: PaymentAccountObservation | undefined,
): PaymentAccountSelection {
  if (input.expectedProfileRevision === undefined) return { kind: 'without-saved-method' };
  if (
    !input.expectedProfileRevision ||
    !input.buyerAccountId ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(input.providerNamespace) ||
    !observation ||
    observation.state !== 'ready' ||
    observation.onSessionReuse !== true ||
    observation.buyerAccountId !== input.buyerAccountId ||
    observation.providerNamespace !== input.providerNamespace ||
    observation.livemode !== input.livemode ||
    observation.profileRevision !== input.expectedProfileRevision ||
    !/^cus_[A-Za-z0-9]{1,120}$/.test(observation.customerId)
  )
    return { kind: 'unavailable' };

  return {
    kind: 'captured',
    binding: Object.freeze({
      buyerAccountId: input.buyerAccountId,
      providerNamespace: input.providerNamespace,
      livemode: input.livemode,
      profileRevision: input.expectedProfileRevision,
      customerId: observation.customerId,
    }),
  };
}
