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
export function offerScope(offer: Listing, peers: readonly Listing[], locale: Locale = getLocale()) {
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

/** History can include unmapped or invalid historical terms. Never fill them from a current listing. */
export function historyScopes<
  T extends { id: string; targetSubjectId: string; contentEdition: unknown; contentPost: unknown },
>(records: readonly T[], title: (record: T) => string) {
  const peers = records.map((record) => {
    const capture = capturedBenefit(record.contentEdition, record.targetSubjectId, record.contentPost);
    const terms = capture.kind === 'mapped' ? capture.terms : null;
    return {
      id: record.id,
      title: title(record),
      contentEdition: terms?.delivery === 'fixed-content-edition' ? terms : null,
      contentPost: terms?.delivery === 'eligible-post-revisions' ? terms : null,
    };
  });
  return peers.map((peer) => offerScope(peer, peers));
}

// Full references belong in record details. For a collision expose only the
// differing UUID digits between the shared prefix and suffix.
export function historyReference(id: string, ids: readonly string[]) {
  const short = shortenIdentifier(id);
  const peers = ids.filter((peer) => peer !== id && shortenIdentifier(peer) === short);
  if (!peers.length) return short;
  return [...id]
    .map((digit, index) =>
      index < 4 || index >= id.length - 6 || peers.some((peer) => peer[index] !== digit) ? digit : '…',
    )
    .join('')
    .replace(/…+/g, '…');
}
