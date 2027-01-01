import type { SubjectOffer, SubjectOffersData } from '../../checkout/subject-offers';
import type { FakeRoute } from '../fake-modules';
import offer from '../recorded/offer.json';
import { fixedEditionTerms } from './entitlements';
import { purchaseSubject, purchaseSubjectId } from './purchase-subject';
import { postOfferFixture, recordedStripeUnit } from './creator-offers';

/** The example lists and current terms share one edition. Historical receipts retain their own disclosure. */
export function fixedOfferTerms(currency: string) {
  return {
    revision: 3,
    moneyUnit: currency === 'jpy' ? { ...recordedStripeUnit, exponent: 0 as const } : recordedStripeUnit,
    taxBehavior: 'exclusive',
    contentEdition: fixedEditionTerms,
    contentPost: null,
  } as const;
}

export const subjectOfferFixture: SubjectOffer = {
  id: offer.offer.id,
  targetSubjectId: offer.offer.targetSubjectId,
  title: offer.offer.title,
  currency: offer.offer.currency,
  unitAmountMinor: offer.offer.unitAmountMinor,
  ...fixedOfferTerms(offer.offer.currency),
};
export const postSubjectOffer: SubjectOffer = {
  ...subjectOfferFixture,
  id: postOfferFixture.id,
  contentEdition: null,
  contentPost: postOfferFixture.contentPost,
};
export type SubjectPurchaseStoryState =
  | 'ready'
  | 'next-page'
  | 'pending'
  | 'empty'
  | 'preparing'
  | 'partial-preparing'
  | 'denied'
  | 'unavailable'
  | 'cursor-error'
  | 'long-title'
  | 'mapped-price-unknown'
  | 'unknown-mapping';
export function subjectOffersStoryPage(state: SubjectPurchaseStoryState): SubjectOffersData | { kind: 'pending' } {
  if (state === 'pending' || state === 'preparing' || state === 'unavailable' || state === 'cursor-error')
    return { kind: state };
  if (state === 'denied') return { kind: 'denied', status: 403, code: 'insufficient_scope' };
  return {
    kind: 'ready',
    offers:
      state === 'empty'
        ? []
        : [
            {
              ...subjectOfferFixture,
              ...(state === 'long-title'
                ? { title: 'An annotated edition with translations and illustrations / '.repeat(12) }
                : {}),
              ...(state === 'mapped-price-unknown' ? { moneyUnit: null, taxBehavior: null } : {}),
              ...(state === 'unknown-mapping' ? { contentEdition: null } : {}),
            },
          ],
    next: state === 'ready' || state === 'partial-preparing' ? 'constructed-signed-continuation' : null,
    projectionState: state === 'partial-preparing' ? 'preparing' : 'ready',
  };
}

let check: { subjectId: string; reads: number } | undefined;

export function offerCheckReads() {
  return check?.reads;
}

/** Stage an incomplete initial projection followed by a definitive directory response. */
export function prepareOfferCheck(subjectId: string) {
  const visit = { subjectId, reads: 0 };
  check = visit;
  return () => {
    if (check === visit) check = undefined;
  };
}

// Only the transport failure story uses this subject. Ordinary subjects without a shop have no listings.
export const unavailableOffersSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000009502';
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/offers$/,
    story: ({ match, request }) => {
      if (match?.[1] === unavailableOffersSubjectId) return { status: 503, code: 'dependency_unavailable' };
      if (new URL(request.url).searchParams.has('cursor')) return { status: 400, code: 'invalid_cursor' };
      if (check && check.subjectId === match?.[1]) {
        check.reads += 1;
        if (check.reads === 1) return { status: 202 };
        if (check.subjectId === purchaseSubjectId) {
          return {
            status: 200,
            offers: [purchaseSubject(subjectOfferFixture)],
            next: null,
            projectionState: check.reads === 2 ? 'preparing' : 'ready',
          };
        }
      }
      return { status: 200, offers: [], next: null, projectionState: 'ready' };
    },
    fixture: () => ({ status: 503, code: 'dependency_unavailable' }),
  },
];
