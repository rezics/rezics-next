import { archiveOffers, delistedCreatorOfferFixture, publicArchiveOffer, issuePrice } from './creator-offers';
import { historyId, historySlice } from './commerce-history';
import { storyAccountId, storyViewerId } from './identities';
import { purchaseSubject } from './purchase-subject';
import type { FakeRoute } from '../fake-modules.ts';
import type { KernelRecording } from '../fake.ts';
import { fixedEditionTerms, mappedEntitlement, setPurchaseHistory } from './entitlements';
import { fixedOfferTerms, postSubjectOffer } from './subject-offers';
import { shellErrorOfferId, shellOfferFailure } from './shell-errors';
import history from '../recorded/thread-history-thread.json';
import pending from '../recorded/order-pending.json';
import paid from '../recorded/order-paid.json';
import failed from '../recorded/order-failed.json';
import type { AcquisitionProblem } from '../../checkout/offer-recovery';
import type { OrderMoney } from '../../checkout/order';

// Synthetic receipt operands belong to these stories only. No charge or unit is inferred from a live offer.
export const receiptStoryMoney: OrderMoney = {
  currency: 'usd',
  unitAmountMinor: 1200,
  taxCode: 'txcd_10302000',
  amountTaxMinor: 96,
  moneyUnit: { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' },
  taxBehavior: 'exclusive',
  recordedPresentment: null,
  recordedCharge: {
    currency: 'usd',
    moneyUnit: { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' },
    amountTotalMinor: 1296,
    amountTaxMinor: 96,
  },
};
export const receiptUnknownTotals: OrderMoney = {
  ...receiptStoryMoney,
  moneyUnit: null,
  taxBehavior: null,
  amountTaxMinor: null,
  recordedCharge: null,
  recordedPresentment: null,
};
let receiptMoney = false;
export function setReceiptMoneyStory(enabled: boolean) {
  receiptMoney = enabled;
}

let interruptedOrder: { reads: number } | undefined;
export function interruptPendingOrder() {
  interruptedOrder = { reads: 0 };
  return () => {
    interruptedOrder = undefined;
  };
}
export function pendingOrderReads() {
  return interruptedOrder?.reads;
}

// Constructed current native 409 bodies, not recordings or an ownership lookup.
export const acquisitionProblems = {
  owned: {
    type: 'https://rezics.com/problems/benefit_already_owned',
    title: 'Benefit Already Owned',
    status: 409,
    code: 'benefit_already_owned',
    retryable: false,
    effect_status: 'not_applied',
    request_id: '0192f3a0-6c1e-7b2a-9d4e-000000000071',
    entitlementId: mappedEntitlement.id,
    orderId: mappedEntitlement.orderId,
  },
  pending: {
    type: 'https://rezics.com/problems/acquisition_pending',
    title: 'Acquisition Pending',
    status: 409,
    code: 'acquisition_pending',
    retryable: false,
    effect_status: 'not_applied',
    request_id: '0192f3a0-6c1e-7b2a-9d4e-000000000072',
    orderId: pending.order.id,
  },
} satisfies Record<string, AcquisitionProblem>;

let mappedOrder = false;
export function setMappedOrderStory(enabled: boolean) {
  mappedOrder = enabled;
}

// Tie one captured Post to the existing Content history, including its exact author and route.
const source = history.thread.firstPost;
const postTerms = postSubjectOffer.contentPost!;
const purchaseTime = '2026-10-30T11:40:00.000Z';

// Same subject, price and minute. The capture is the useful difference.
const purchases = [
  mappedEntitlement,
  {
    ...mappedEntitlement,
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000031',
    orderId: '0192f3a0-6c1e-7b2a-9d4e-000000000032',
    offerId: '0192f3a0-6c1e-7b2a-9d4e-000000000033',
    contentEdition: null,
    contentPost: {
      ...postTerms,
      creatorAccountId: source.authorId,
      benefit: { ...postTerms.benefit, resource: { id: source.id, route: source.route } },
    },
  },
  {
    ...mappedEntitlement,
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000041',
    orderId: '0192f3a0-6c1e-7b2a-9d4e-000000000042',
    offerId: '0192f3a0-6c1e-7b2a-9d4e-000000000043',
    contentEdition: {
      ...fixedEditionTerms,
      benefit: {
        ...fixedEditionTerms.benefit,
        resource: { route: 0, id: '0192f3a0-6c1e-7b2a-9d4e-000000000044' },
        version: { revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000045', sha256: 'b'.repeat(64) },
      },
    },
  },
];
const purchaseOrders = purchases.map(({ id, orderId, offerId, contentEdition, contentPost }) => ({
  ...paid.order,
  ...receiptStoryMoney,
  createdAt: purchaseTime,
  id: orderId,
  entitlementId: id,
  offerId,
  contentEdition,
  contentPost,
  offerRevision: 3,
  checkoutUrl: null,
}));
// A failed payment followed by another attempt for the same Post, after an earlier edition purchase.
const attempts = [pending.order, failed.order].map((order, index) => ({
  ...order,
  ...receiptStoryMoney,
  title: 'The Little Prince: illustrator’s notebook',
  offerId: postSubjectOffer.id,
  offerRevision: 2,
  unitAmountMinor: 450,
  recordedCharge: null,
  amountTaxMinor: null,
  contentEdition: null,
  contentPost: postTerms,
  createdAt: index === 0 ? '2026-10-30T11:40:52.000Z' : '2026-10-30T11:40:05.000Z',
  checkoutUrl: null,
  checkoutExpiresAt: null,
}));
const historyOrders = [...attempts, { ...purchaseOrders[0]!, createdAt: paid.order.createdAt }];
let showAttempts = false;
export function showOrderAttempts() {
  showAttempts = true;
  return () => {
    showAttempts = false;
  };
}
function issueHistory() {
  return archiveOffers().map(({ offer, subject }, index) => {
    const title = offer.title;
    const createdAt = new Date(Date.UTC(2026, 9 - Math.floor(index / 4), 27 - (index % 4), 10, 15)).toISOString();
    const { unitAmountMinor, amountTaxMinor, amountTotalMinor } = issuePrice(index);
    const order = {
      ...paid.order,
      ...receiptStoryMoney,
      unitAmountMinor,
      amountTaxMinor,
      recordedCharge: { ...receiptStoryMoney.recordedCharge!, amountTaxMinor, amountTotalMinor },
      id: historyId(index, 5),
      entitlementId: historyId(index, 6),
      title,
      subject,
      offerId: offer.id,
      offerRevision: 2,
      targetSubjectId: offer.targetSubjectId,
      contentEdition: offer.contentEdition,
      contentPost: null,
      createdAt,
      checkoutUrl: null,
      checkoutExpiresAt: null,
    };
    const grant = {
      ...mappedEntitlement,
      id: order.entitlementId,
      orderId: order.id,
      offerId: offer.id,
      summary: subject,
      targetSubjectId: offer.targetSubjectId,
      contentEdition: offer.contentEdition,
      grantedAt: createdAt,
      ...(index % 8 === 3 ? { active: false, revokedAt: '2026-10-30T10:15:00Z', revokeReason: 'refund' as const } : {}),
    };
    return { offer, order, grant };
  });
}
let issues: ReturnType<typeof issueHistory> | undefined;
export function showIssues() {
  issues = issueHistory();
  setPurchaseHistory(issues.map((row) => row.grant));
  return () => {
    issues = undefined;
    setPurchaseHistory();
  };
}
let similar = false;
export function similarPurchases() {
  similar = true;
  setPurchaseHistory(purchases.map((record) => ({ ...record, grantedAt: purchaseTime })));
  return () => {
    similar = false;
    setPurchaseHistory();
  };
}

const offerId = /^\/v1\/offers\/([^/]+)$/;
const orderId = /^\/v1\/orders\/([^/]+)$/;

function demoSubjectLabels(recordings: Record<string, KernelRecording>): Record<string, string> | undefined {
  const subject = recordings.subject?.subject;
  if (!subject || typeof subject !== 'object') return;
  const labels = (subject as Record<string, unknown>).labels;
  return labels && typeof labels === 'object' ? (labels as Record<string, string>) : undefined;
}

function localizedSubject(
  recording: Record<string, unknown>,
  locale: string,
  labels: Record<string, string> | undefined,
): Record<string, unknown> | undefined {
  const value = labels?.[locale] ?? labels?.en;
  if (typeof value !== 'string' || !recording.subject || typeof recording.subject !== 'object') return;
  return {
    ...recording,
    subject: { ...(recording.subject as Record<string, unknown>), label: { value, language: locale } },
  };
}

/** Story offers receive the same localized subject label as the subject read for this demo subject. */
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/orders$/,
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return;
      if (issues) {
        const page = historySlice('orders', new URL(request.url).searchParams.get('cursor'), issues);
        return page
          ? { status: 200, orders: page.items.map((row) => row.order), next: page.next }
          : { status: 409, code: 'stale_cursor' };
      }
      if (similar) return { status: 200, orders: purchaseOrders.map(purchaseSubject), next: null };
      if (!receiptMoney) return;
      if (new URL(request.url).searchParams.has('cursor')) return { status: 409, code: 'stale_cursor' };
      return {
        status: 200,
        orders: showAttempts
          ? historyOrders.map(purchaseSubject)
          : [failed, paid, pending].map(({ order }) =>
              purchaseSubject({
                ...order,
                ...receiptStoryMoney,
                offerRevision: 1,
                contentEdition: null,
                contentPost: null,
                recordedCharge: order.settlement === 'paid' ? receiptStoryMoney.recordedCharge : null,
                amountTaxMinor: order.settlement === 'paid' ? receiptStoryMoney.amountTaxMinor : null,
              }),
            ),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: offerId,
    story: ({ request, recordings, match }) => {
      if (!match) return;
      const id = decodeURIComponent(match[1]!);
      const item = issues?.find((row) => row.offer.id === id);
      const archived = item ? { ...item.offer, subject: item.order.subject } : publicArchiveOffer(id);
      if (id === delistedCreatorOfferFixture.id || archived?.state === 'delisted')
        return { status: 404, code: 'not_found' };
      if (archived) return { status: 200, offer: archived };
      const recovering = id === shellErrorOfferId;
      if (recovering) {
        const failure = shellOfferFailure();
        if (failure) return failure;
      }
      const post = id === postSubjectOffer.id;
      const sold = similar ? purchases.find((record) => record.offerId === id) : undefined;
      const recording =
        post || sold || recovering
          ? recordings.offer
          : Object.values(recordings).find((candidate) => {
              const offer = candidate.offer;
              return !!offer && typeof offer === 'object' && (offer as Record<string, unknown>).id === id;
            });
      if (!recording?.offer || typeof recording.offer !== 'object') return;
      const offer = recording.offer as Record<string, unknown>;
      const labels = demoSubjectLabels(recordings);
      const locale = new URL(request.url).searchParams.get('languages') ?? 'en';
      const localized = localizedSubject(offer, locale, labels);
      if (!localized) return;
      const currency = offer.currency;
      const current =
        [recordings.offer, recordings['offer-cjk']].includes(recording) &&
        offer.targetSubjectId === fixedEditionTerms.targetSubjectId &&
        (currency === 'usd' || currency === 'jpy' || currency === 'eur');
      return {
        ...recording,
        offer: purchaseSubject(
          sold
            ? {
                ...localized,
                ...fixedOfferTerms('usd'),
                id,
                contentEdition: sold.contentEdition,
                contentPost: sold.contentPost,
              }
            : post
              ? { ...localized, ...postSubjectOffer }
              : current
                ? { ...localized, ...fixedOfferTerms(currency), id }
                : localized,
        ),
      };
    },
  },
  {
    method: 'GET',
    path: orderId,
    story: ({ request, recordings, match }) => {
      if (!match) return;
      const id = decodeURIComponent(match[1]!);
      const interrupted = id === pending.order.id && interruptedOrder;
      if (interrupted) {
        if (!request.headers.has('authorization')) return { status: 401 };
        interrupted.reads++;
        if (storyAccountId() !== storyViewerId) return { status: 404, code: 'not_found' };
        if (interrupted.reads === 1) return { status: 503, code: 'dependency_unavailable' };
      }
      if (issues) {
        if (!request.headers.has('authorization')) return { status: 401 };
        const item = issues.find((row) => row.order.id === id);
        return item ? { status: 200, order: item.order } : { status: 404 };
      }
      if (similar || showAttempts) {
        if (!request.headers.has('authorization')) return { status: 401 };
        const order = (showAttempts ? historyOrders : purchaseOrders).find((row) => row.id === id);
        return order ? { status: 200, order: purchaseSubject(order) } : { status: 404 };
      }
      const recording = Object.values(recordings).find((candidate) => {
        const order = candidate.order;
        return !!order && typeof order === 'object' && (order as Record<string, unknown>).id === id;
      });
      if (!recording?.order || typeof recording.order !== 'object') return;
      const labels = demoSubjectLabels(recordings);
      const locale = new URL(request.url).searchParams.get('languages') ?? 'en';
      const localized = localizedSubject(recording.order as Record<string, unknown>, locale, labels);
      if (!localized) return;
      return {
        ...recording,
        order: purchaseSubject({
          ...localized,
          contentEdition: mappedOrder ? fixedEditionTerms : null,
          contentPost: null,
          ...(receiptMoney || interrupted
            ? {
                ...receiptStoryMoney,
                amountTaxMinor: localized.settlement === 'paid' ? receiptStoryMoney.amountTaxMinor : null,
                recordedCharge: localized.settlement === 'paid' ? receiptStoryMoney.recordedCharge : null,
              }
            : receiptUnknownTotals),
        }),
      };
    },
  },
];
