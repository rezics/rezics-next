import { historyId, historySlice } from './commerce-history';
import recordedOffer from '../recorded/offer.json';
import { fixedEditionTerms } from './entitlements';
import type { CreatorOffer, CreatorOffersData } from '../../checkout/creator-offers';
import type { CommerceMoneySchema, ConfiguredSaleCurrencyRule, StripeMoneyUnit } from '../../checkout/money-schema';
import type { FakeRoute } from '../fake-modules';

/** Explicit adopted unit/configuration input for price-field examples, never account or selling authority. */
export const recordedStripeUnit: StripeMoneyUnit = Object.freeze({
  system: 'stripe-api',
  exponent: 2,
  factsVersion: 'stripe-money-v1',
});
export const configuredUsdRule: ConfiguredSaleCurrencyRule = Object.freeze({
  currency: 'usd',
  unit: recordedStripeUnit,
  minAmountMinor: 50,
  maxAmountMinor: 99999999,
  chargeMultiple: 1,
});
export const configuredPriceExample: CommerceMoneySchema = Object.freeze({
  factsVersion: 'stripe-money-v1',
  taxBehavior: 'exclusive',
  configuredSaleCurrencies: Object.freeze([configuredUsdRule, { ...configuredUsdRule, currency: 'eur' as const }]),
});

const id = (n: number) => `019a2100-0000-7000-8000-2200${String(n).padStart(8, '0')}`;
export const creatorOfferFixture: CreatorOffer = {
  id: id(3),
  targetSubjectId: id(30),
  title: 'A field guide to quiet places',
  currency: 'usd',
  unitAmountMinor: 1200,
  moneyUnit: recordedStripeUnit,
  taxBehavior: 'exclusive',
  taxCode: 'txcd_10302000',
  royaltyBasisPoints: 9000,
  state: 'active',
  revision: 2,
  contentEdition: {
    benefit: {
      kind: 'content-edition',
      resourceType: 'content.edition',
      resource: { route: 0x2200, id: id(40) },
      version: { revisionId: id(41), sha256: 'a'.repeat(64) },
      action: 'edition:read',
    },
    creatorAccountId: id(20),
    targetSubjectId: id(30),
    source: { licence: 'CC-BY-4.0' },
    saleTermsReference: 'edition-publication-v1',
    delivery: 'fixed-content-edition',
    acquisition: 'one-time-account-bound',
    quantity: 1,
  },
  contentPost: null,
};
export const delistedCreatorOfferFixture: CreatorOffer = {
  ...creatorOfferFixture,
  id: id(2),
  title: 'Earlier edition — archived offer',
  currency: 'jpy',
  unitAmountMinor: 800,
  moneyUnit: { system: 'stripe-api', exponent: 0, factsVersion: 'stripe-money-v1' },
  taxBehavior: null,
  contentEdition: null,
  state: 'delisted',
  revision: 3,
};
const sameTitleEdition: CreatorOffer = {
  ...creatorOfferFixture,
  id: recordedOffer.offer.id,
  title: recordedOffer.offer.title,
  revision: 3,
  unitAmountMinor: recordedOffer.offer.unitAmountMinor,
  targetSubjectId: fixedEditionTerms.targetSubjectId,
  contentEdition: fixedEditionTerms,
};
export const postOfferFixture: CreatorOffer = {
  ...sameTitleEdition,
  id: id(51),
  contentEdition: null,
  contentPost: {
    benefit: {
      kind: 'content-post',
      resourceType: 'content.post',
      resource: { route: 0x2200, id: id(52) },
      action: 'post:read',
    },
    creatorAccountId: fixedEditionTerms.creatorAccountId,
    targetSubjectId: fixedEditionTerms.targetSubjectId,
    saleTermsReference: 'content-post-revisions-v1',
    delivery: 'eligible-post-revisions',
    acquisition: 'one-time-account-bound',
    quantity: 1,
  },
};
export type CreatorOffersStory =
  | 'busy'
  | 'same-title'
  | 'history'
  | 'second-page'
  | 'later-empty'
  | 'empty'
  | 'denied'
  | 'unavailable'
  | 'error'
  | 'stale'
  | 'preparing'
  | 'long-title';

let selectedStory: CreatorOffersStory | undefined;
/** Illustrative transport state for the existing page harness; never a production caller. */
export function setCreatorOffersStory(state?: CreatorOffersStory): void {
  selectedStory = state;
}

// A publisher issues monthly field notes. Some titles were reissued with new annotations.
const series = [
  'Working waterfronts',
  'A field guide to quiet places',
  'Night trains of Europe',
  'Notes from the coast',
];
export function issuePrice(index: number) {
  const issues = [
    { unitAmountMinor: 900, amountTaxMinor: 72, amountTotalMinor: 972 },
    { unitAmountMinor: 1200, amountTaxMinor: 96, amountTotalMinor: 1296 },
    { unitAmountMinor: 750, amountTaxMinor: 60, amountTotalMinor: 810 },
    { unitAmountMinor: 450, amountTaxMinor: 36, amountTotalMinor: 486 },
  ];
  return issues[index % 8 === 6 ? 1 : index % 4]!;
}
export function archiveOffers() {
  const terms = creatorOfferFixture.contentEdition!;
  return Array.from({ length: 35 }, (_, index) => {
    const issue = index % 8 === 6 ? index - 1 : index;
    const title =
      (issue === 8
        ? 'Working waterfronts: the last boatyards of the northern isles, with shipwright interviews and annotated harbour maps'
        : series[issue % series.length]) +
      ' · ' +
      new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        Date.UTC(2026, 9 - Math.floor(issue / 4)),
      );
    const targetSubjectId = historyId(issue, 1);
    const offer: CreatorOffer = {
      ...creatorOfferFixture,
      id: historyId(index, 2),
      title,
      targetSubjectId,
      unitAmountMinor: issuePrice(index).unitAmountMinor,
      state: index % 4 === 3 ? 'delisted' : 'active',
      revision: index % 4 === 3 ? 3 : 2,
      contentEdition: {
        ...terms,
        targetSubjectId,
        benefit: {
          ...terms.benefit,
          resource: { ...terms.benefit.resource, id: historyId(index, 3) },
          version: { ...terms.benefit.version, revisionId: historyId(index, 4) },
        },
      },
    };
    const subject = { ...recordedOffer.offer.subject, id: targetSubjectId, label: { value: title, language: 'en' } };
    return { offer, subject };
  });
}

export function publicArchiveOffer(id: string) {
  if (selectedStory !== 'busy') return;
  const item = archiveOffers().find((row) => row.offer.id === id);
  if (item) return { ...item.offer, subject: item.subject };
}

export const creatorOffersLaterEmptyCursor = 'story-later-empty-cursor-placeholder';
export const creatorOffersLaterEmptyContinuationCursor = 'story-later-empty-continuation-placeholder';

export function creatorOffersStoryPage(state: CreatorOffersStory): CreatorOffersData {
  if (state === 'same-title')
    return {
      kind: 'ready',
      offers: [
        sameTitleEdition,
        postOfferFixture,
        {
          ...delistedCreatorOfferFixture,
          title: sameTitleEdition.title,
          targetSubjectId: sameTitleEdition.targetSubjectId,
        },
      ],
      next: null,
    };
  if (['denied', 'unavailable', 'error', 'stale', 'preparing'].includes(state)) {
    if (
      state === 'denied' ||
      state === 'unavailable' ||
      state === 'error' ||
      state === 'stale' ||
      state === 'preparing'
    )
      return { kind: state };
  }
  return {
    kind: 'ready',
    offers:
      state === 'empty'
        ? []
        : state === 'second-page'
          ? [delistedCreatorOfferFixture]
          : [
              {
                ...creatorOfferFixture,
                ...(state === 'long-title'
                  ? { title: 'A very long captured title / '.repeat(18) + '無空白の長い題名'.repeat(20) }
                  : {}),
              },
              {
                ...delistedCreatorOfferFixture,
                ...(state === 'history' ? { title: creatorOfferFixture.title } : {}),
              },
              {
                ...creatorOfferFixture,
                id: id(1),
                currency: 'eur',
                unitAmountMinor: 675,
                title: 'Notes from the coast',
              },
            ],
    next:
      state === 'empty' || state === 'second-page'
        ? null
        : state === 'later-empty'
          ? creatorOffersLaterEmptyCursor
          : 'story-signed-cursor-placeholder',
  };
}
// Story transport has no deployment sale configuration. Keep it unavailable rather than invent qualification.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/commerceMoney',
    story: () => ({ status: 503, code: 'dependency_unavailable' }),
    fixture: () => ({ status: 503, code: 'dependency_unavailable' }),
  },
  {
    method: 'GET',
    path: '/v1/offers',
    story: ({ request }) => {
      const search = new URL(request.url).searchParams;
      const cursor = search.get('cursor');
      if (selectedStory === 'busy') {
        const page = historySlice('offers', cursor, archiveOffers());
        return page
          ? { status: 200, offers: page.items.map((row) => row.offer), next: page.next }
          : { status: 409, code: 'stale_cursor' };
      }
      const page =
        selectedStory === 'later-empty' && cursor === creatorOffersLaterEmptyCursor
          ? { kind: 'ready' as const, offers: [], next: creatorOffersLaterEmptyContinuationCursor }
          : creatorOffersStoryPage(search.has('cursor') ? 'second-page' : (selectedStory ?? 'history'));
      return page.kind === 'ready' ? { status: 200, offers: page.offers, next: page.next } : undefined;
    },
  },
];
