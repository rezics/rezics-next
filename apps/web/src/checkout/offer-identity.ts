import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { capturedBenefit, type ContentEditionTerms, type ContentPostTerms } from './benefit';

type Listing = {
  id: string;
  title: string;
  contentEdition: ContentEditionTerms | null;
  contentPost: ContentPostTerms | null;
};

/** The captured scope, then the routed target only when the same title and scope recur. */
export function offerScope(offer: Listing, peers: readonly Listing[] = [], locale: Locale = getLocale()) {
  const terms = offer.contentPost ?? offer.contentEdition;
  if (!terms) return '';
  const label =
    terms.delivery === 'eligible-post-revisions'
      ? m.benefit_post_heading({}, { locale })
      : m.benefit_heading({}, { locale });
  const { id, route } = terms.benefit.resource;
  const others = peers.flatMap((peer) => {
    const other = peer.contentPost ?? peer.contentEdition;
    if (peer.title !== offer.title || other?.delivery !== terms.delivery) return [];
    const resource = other.benefit.resource;
    return resource.id === id && resource.route === route ? [] : [resource];
  });
  if (!others.length) return label;
  const short = shortenIdentifier(
    id,
    others.map((resource) => resource.id),
  );
  return label + ' · ' + (others.some((resource) => resource.id === id) ? route + '/' : '') + short;
}

export function distinctOfferTitle(offer: Listing, peers: readonly Listing[], locale: Locale = getLocale()) {
  const scope = offerScope(offer, peers, locale);
  return scope && peers.some((peer) => peer.id !== offer.id && peer.title === offer.title)
    ? offer.title + ' · ' + scope
    : offer.title;
}

/** A history row uses the recorded scope. Its order reference can distinguish purchases of the same scope. */
export function historyScope(record: { targetSubjectId: string; contentEdition: unknown; contentPost: unknown }) {
  const capture = capturedBenefit(record.contentEdition, record.targetSubjectId, record.contentPost);
  if (capture.kind !== 'mapped') return '';
  return capture.terms.delivery === 'eligible-post-revisions' ? m.benefit_post_heading() : m.benefit_heading();
}
