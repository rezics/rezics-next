import type { Locale } from '../../paraglide/runtime.js';
import { configuredHostedEpubOffer, hostedEpubHref, type HostedEpubBinding } from './epub-offer';
import { hostedEpubMediaType } from './epub-format';
import { admitsHostedEpubAcquisition } from './epub.server';

/** Bind the directory's admission and download link to the same configured publication. */
export function configuredEpubAcquisition(binding: HostedEpubBinding, locale: Locale) {
  const offer = configuredHostedEpubOffer(binding);
  if (!offer) return null;
  return {
    editionSubjectId: offer.editionSubjectId,
    language: offer.language,
    mediaType: hostedEpubMediaType,
    admit: (request: Request, signal: AbortSignal) => admitsHostedEpubAcquisition(request, offer, locale, signal),
    href: () => hostedEpubHref(offer, locale),
  } as const;
}
