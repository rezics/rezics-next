import { GrantDeniedError } from '../access/grant-commands.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import captureTerms from './prepaid-author-support-capture.sql';
import {
  type PrepaidAuthorSupportBinding,
  type ReadAdmittedPrepaidAuthorSupportTerms,
} from './prepaid-author-support-read.ts';
import readTerms from './prepaid-author-support-read.sql';
import { isPrepaidAuthorSupportTerm, type PrepaidAuthorSupportTerm } from './prepaid-author-support.ts';

type AdmittedTerms = PrepaidAuthorSupportBinding &
  Readonly<{ kind: 'prepaid-author-support'; term: PrepaidAuthorSupportTerm }>;

function storageBinding(terms: PrepaidAuthorSupportBinding, route: number) {
  return {
    route,
    order_id: terms.orderId,
    buyer_account_id: terms.buyerAccountId,
    seller_account_id: terms.sellerAccountId,
    beneficiary_account_id: terms.beneficiaryAccountId,
    target_subject_id: terms.targetSubjectId,
    offer_id: terms.offerId,
    offer_revision: terms.offerRevision,
  };
}

/** Call in the original buyer order command after private offer authority admits these exact terms. */
export async function capturePrepaidAuthorSupport(tx: CommandTransaction, terms: AdmittedTerms): Promise<void> {
  const route = routeOf(terms.buyerAccountId);
  const sellerRoute = routeOf(terms.sellerAccountId);
  if (
    route === null ||
    routeOf(terms.orderId) !== route ||
    sellerRoute === null ||
    routeOf(terms.offerId) !== sellerRoute ||
    routeOf(terms.beneficiaryAccountId) === null ||
    routeOf(terms.targetSubjectId) === null ||
    terms.buyerAccountId === terms.sellerAccountId ||
    terms.buyerAccountId === terms.beneficiaryAccountId ||
    !Number.isInteger(terms.offerRevision) ||
    terms.offerRevision < 1 ||
    terms.offerRevision > 2_147_483_647 ||
    terms.kind !== 'prepaid-author-support' ||
    !isPrepaidAuthorSupportTerm(terms.term)
  )
    throw new TypeError('Invalid prepaid author support terms');

  const command = currentCommand(tx);
  const authorization = command.authorization;
  if (
    command.partition !== partitionOf(route) ||
    command.basis?.actorAccountId !== terms.buyerAccountId ||
    authorization?.action !== 'order:create' ||
    authorization.mode !== 'execute' ||
    authorization.resource.route !== route ||
    authorization.resource.id !== terms.orderId
  )
    throw new GrantDeniedError();

  const result = await captureTerms.run(tx, {
    ...storageBinding(terms, route),
    transaction_id: command.transactionId,
    term: terms.term,
  });
  if (result?.captured !== true) throw new GrantDeniedError();
}

/** Exact private capture read for the payment reader's bounded buyer-home snapshot. */
export const readAdmittedPrepaidAuthorSupportTerms: ReadAdmittedPrepaidAuthorSupportTerms = async (client, input) => {
  const binding = storageBinding(input, input.buyerRoute);
  const row = await readTerms.run(client, binding);
  if (!row || !isPrepaidAuthorSupportTerm(row.term)) return null;
  return {
    orderId: input.orderId,
    buyerAccountId: input.buyerAccountId,
    sellerAccountId: input.sellerAccountId,
    beneficiaryAccountId: input.beneficiaryAccountId,
    targetSubjectId: input.targetSubjectId,
    offerId: input.offerId,
    offerRevision: input.offerRevision,
    kind: 'prepaid-author-support',
    term: row.term,
  };
};
