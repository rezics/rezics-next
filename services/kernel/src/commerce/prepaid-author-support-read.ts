import type { Pool } from 'pg';
import { readAccountCommandState } from '../access/account-data.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import {
  isPrepaidAuthorSupportTerm,
  prepaidAuthorSupportStatus,
  type PrepaidAuthorSupportTerm,
  type PrepaidSupportStatus,
} from './prepaid-author-support.ts';
import { readOrder, readOrderPaidDisposition } from './store.ts';

export type PrepaidAuthorSupportBinding = Readonly<{
  orderId: string;
  buyerAccountId: string;
  sellerAccountId: string;
  beneficiaryAccountId: string;
  targetSubjectId: string;
  offerId: string;
  offerRevision: number;
}>;

type SupportRead = PrepaidAuthorSupportBinding & Readonly<{ time: AuthoritativeTime; deadline: number }>;

/** Read durable admitted terms from the supplied buyer-home snapshot using only this client. */
export type ReadAdmittedPrepaidAuthorSupportTerms = (
  client: AccessClient,
  input: SupportRead & Readonly<{ buyerRoute: number }>,
) => Promise<
  (PrepaidAuthorSupportBinding & Readonly<{ kind: 'prepaid-author-support'; term: PrepaidAuthorSupportTerm }>) | null
>;

/** Server-only payment observation. The caller must enforce current private Access and owns any support grant. */
export function createPrepaidAuthorSupportReader(pool: Pool, readAdmittedTerms: ReadAdmittedPrepaidAuthorSupportTerms) {
  return async (input: SupportRead): Promise<PrepaidSupportStatus> => {
    const {
      orderId,
      buyerAccountId,
      sellerAccountId,
      beneficiaryAccountId,
      targetSubjectId,
      offerId,
      offerRevision,
      time,
      deadline,
    } = input;
    const inactive = { state: 'inactive' } as const;
    const buyerRoute = routeOf(buyerAccountId);
    const sellerRoute = routeOf(sellerAccountId);
    if (
      buyerRoute === null ||
      routeOf(orderId) !== buyerRoute ||
      sellerRoute === null ||
      routeOf(offerId) !== sellerRoute ||
      routeOf(beneficiaryAccountId) === null ||
      routeOf(targetSubjectId) === null ||
      buyerAccountId === sellerAccountId ||
      buyerAccountId === beneficiaryAccountId ||
      !Number.isInteger(offerRevision) ||
      offerRevision < 1 ||
      offerRevision > 2_147_483_647
    )
      return inactive;
    if (!Number.isFinite(deadline)) throw new TypeError('Invalid prepaid support deadline');
    const now = new Date(authoritativeTimeValue(time));
    requireAccessDeadline(deadline);

    const status = await withBoundedReadOnlyTransaction(
      pool,
      deadline,
      async (client) => {
        const partition = await readPartition(client, partitionOf(buyerRoute));
        if (partition?.writeState !== 'active' || partition.movedTo !== null)
          throw new AccessUnavailableError('overloaded');
        const account = await readAccountCommandState(client, buyerRoute, buyerAccountId);
        if (account?.kind !== 'actor' || account.state !== 'active' || account.fenced) return inactive;

        const order = await readOrder(client, buyerRoute, orderId);
        if (
          !order ||
          order.id !== orderId ||
          order.buyerAccountId !== buyerAccountId ||
          order.creatorAccountId !== sellerAccountId ||
          order.targetSubjectId !== targetSubjectId ||
          order.offerId !== offerId ||
          order.offerRevision !== offerRevision ||
          order.settlement !== 'paid' ||
          order.contentPost != null ||
          order.contentEdition != null ||
          order.workBuyout != null
        )
          return inactive;

        const terms = await readAdmittedTerms(
          { query: client.query.bind(client) },
          {
            orderId,
            buyerAccountId,
            sellerAccountId,
            beneficiaryAccountId,
            targetSubjectId,
            offerId,
            offerRevision,
            time,
            deadline,
            buyerRoute,
          },
        );
        if (
          terms?.kind !== 'prepaid-author-support' ||
          !isPrepaidAuthorSupportTerm(terms.term) ||
          terms.orderId !== orderId ||
          terms.buyerAccountId !== buyerAccountId ||
          terms.sellerAccountId !== sellerAccountId ||
          terms.beneficiaryAccountId !== beneficiaryAccountId ||
          terms.targetSubjectId !== targetSubjectId ||
          terms.offerId !== offerId ||
          terms.offerRevision !== offerRevision
        )
          return inactive;

        const payment = await readOrderPaidDisposition(client, {
          orderId,
          buyerAccountId,
          creatorAccountId: sellerAccountId,
          offerId,
          offerRevision,
        });
        if (payment?.disposition?.state !== 'confirmed' || Date.parse(payment.disposition.observedAt) > Number(now))
          return inactive;

        // The term policy's creator is the admitted beneficiary. The payment reader binds the ledger seller.
        const support = { orderId, buyerAccountId, creatorAccountId: beneficiaryAccountId, offerId, offerRevision };
        return prepaidAuthorSupportStatus(
          { ...support, kind: terms.kind, term: terms.term },
          { ...support, firstPaidAt: payment.firstPaidAt, state: 'paid' },
          buyerAccountId,
          beneficiaryAccountId,
          now,
        );
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          throwAccessUnavailable(error);
          return error;
        },
        isUncertainSettledQueryError: () => true,
      },
    );
    authoritativeTimeValue(time);
    requireAccessDeadline(deadline);
    return status;
  };
}
