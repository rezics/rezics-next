import { capturedBenefit } from '../benefit';
import { localizeHref, type Locale } from '../../paraglide/runtime.js';
import type { SubjectOffer } from '../subject-offers';

export function offerReviewHref(offer: SubjectOffer, locale: Locale) {
  return localizeHref(`/offers/${encodeURIComponent(offer.id)}`, { locale });
}

/** The observation is an offer identity and its supplied revision, never a title or Edition. */
export function sameSubjectOffer(a: SubjectOffer, b: SubjectOffer): boolean {
  return a.id === b.id && a.revision === b.revision;
}

export function subjectOfferKey(offer: SubjectOffer): string {
  return JSON.stringify([offer.id, offer.revision]);
}

/** Public and owned presentation share captured terms, but no selection or command state. */
export function readableSubjectOffer(offer: SubjectOffer) {
  const benefit = capturedBenefit(offer.contentEdition, offer.targetSubjectId, offer.contentPost);
  return {
    ...offer,
    contentEdition:
      benefit.kind === 'mapped' && benefit.terms.delivery === 'fixed-content-edition' ? benefit.terms : null,
    contentPost:
      benefit.kind === 'mapped' && benefit.terms.delivery === 'eligible-post-revisions' ? benefit.terms : null,
  };
}

export type CaptureLabel = { edition: number; version: number };

/** Numbers distinguish captures on this bounded page. They are not native titles or stable identifiers. */
export function capturedPageLabels(offers: readonly SubjectOffer[]): ReadonlyMap<string, CaptureLabel> {
  const editions = new Map<string, { number: number; versions: Map<string, number> }>();
  const labels = new Map<string, CaptureLabel>();
  for (const offer of offers) {
    const benefit = capturedBenefit(offer.contentEdition, offer.targetSubjectId, offer.contentPost);
    if (benefit.kind !== 'mapped' || benefit.terms.delivery !== 'fixed-content-edition') continue;
    const { resource, version } = benefit.terms.benefit;
    const editionKey = JSON.stringify([resource.route, resource.id]);
    let edition = editions.get(editionKey);
    if (!edition) {
      edition = { number: editions.size + 1, versions: new Map() };
      editions.set(editionKey, edition);
    }
    const versionKey = JSON.stringify([version.revisionId, version.sha256]);
    let versionNumber = edition.versions.get(versionKey);
    if (versionNumber === undefined) {
      versionNumber = edition.versions.size + 1;
      edition.versions.set(versionKey, versionNumber);
    }
    labels.set(subjectOfferKey(offer), { edition: edition.number, version: versionNumber });
  }
  // Local ordinals only help when there are at least two mapped offers to compare.
  if (labels.size < 2) labels.clear();
  return labels;
}

export type SuppliedDifference = 'same' | 'different' | 'unknown';
export type OfferDifferences = {
  identity: SuppliedDifference;
  title: SuppliedDifference;
  target: SuppliedDifference;
  scope: SuppliedDifference;
  resource: SuppliedDifference;
  version: SuppliedDifference;
  digest: SuppliedDifference;
  licence: SuppliedDifference;
  acquisition: SuppliedDifference;
  quantity: SuppliedDifference;
  price: SuppliedDifference;
  tax: SuppliedDifference;
};
const difference = (same: boolean): SuppliedDifference => (same ? 'same' : 'different');

/** Equality of supplied facts only: no ranking, currency aggregation, tax calculation or catalogue resolution. */
export function suppliedOfferDifferences(first: SubjectOffer, second: SubjectOffer): OfferDifferences {
  const left = readableSubjectOffer(first);
  const right = readableSubjectOffer(second);
  const a = left.contentPost ?? left.contentEdition;
  const b = right.contentPost ?? right.contentEdition;
  const both = a !== null && b !== null;
  const fixed = a?.delivery === 'fixed-content-edition' && b?.delivery === 'fixed-content-edition';
  const sameResource =
    both &&
    a.delivery === b.delivery &&
    a.benefit.resource.route === b.benefit.resource.route &&
    a.benefit.resource.id === b.benefit.resource.id;
  const knownMoney = first.moneyUnit !== null && second.moneyUnit !== null;
  return {
    identity: difference(sameSubjectOffer(first, second)),
    title: difference(first.title === second.title),
    target: difference(first.targetSubjectId === second.targetSubjectId),
    scope: both ? difference(a.delivery === b.delivery) : 'unknown',
    resource: both ? difference(sameResource) : 'unknown',
    version: fixed
      ? difference(sameResource && a.benefit.version.revisionId === b.benefit.version.revisionId)
      : 'unknown',
    digest: fixed ? difference(a.benefit.version.sha256 === b.benefit.version.sha256) : 'unknown',
    licence: fixed ? difference(a.source.licence === b.source.licence) : 'unknown',
    acquisition: both ? difference(a.acquisition === b.acquisition) : 'unknown',
    quantity: both ? difference(a.quantity === b.quantity) : 'unknown',
    price: knownMoney
      ? difference(
          first.currency === second.currency &&
            first.unitAmountMinor === second.unitAmountMinor &&
            first.moneyUnit?.system === second.moneyUnit?.system &&
            first.moneyUnit?.exponent === second.moneyUnit?.exponent &&
            first.moneyUnit?.factsVersion === second.moneyUnit?.factsVersion,
        )
      : 'unknown',
    tax:
      first.taxBehavior === null || second.taxBehavior === null
        ? 'unknown'
        : difference(first.taxBehavior === second.taxBehavior),
  };
}
