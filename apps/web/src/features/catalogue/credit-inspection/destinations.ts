import type { SelectedContext } from '@rezics/composition';
import { catalogueDigest } from '@rezics/definitions/catalogue';
import { literaryAddress } from '../literary-reader/navigation';
import { creditWindowHref } from './navigation';
import type { CreditAssertion, CreditVisit } from './model';

/** Carry one validated source address; the receiving native page resolves its own current Context. */
export function creditDestinationHref(
  href: string,
  visit: CreditVisit,
  credit: CreditAssertion,
  locale: string,
  withVisitReturn: (href: string, value: string, locale: string) => string,
): string {
  if (!/^\/[^/]+\/subjects\//.test(href)) return href;
  const target = new URL(href, 'https://rezics.invalid');
  if (visit.realm) target.searchParams.set('realm', visit.realm);
  const destination = `${target.pathname}${target.search}${target.hash}`;
  const exact = creditWindowHref(visit, locale, credit);
  if (visit.previous) {
    const withOrigin = withVisitReturn(exact, visit.previous, locale);
    const linked = withVisitReturn(destination, withOrigin, locale);
    // A deeper or oversized chain cannot displace the exact credit or an existing admitted destination origin.
    if (linked !== destination) return linked;
  }
  return withVisitReturn(destination, exact, locale);
}

/** The return address is an expectation for a fresh Edition read. */
export function editionTranslatorReturn(
  edition: { id: string; label: string; context: string },
  credit: CreditAssertion,
  definition: string,
  locale: string,
  realm: string | undefined,
  context: SelectedContext | undefined,
): { focus: string; address: string } {
  const { statement } = credit;
  const focus = `direct:${statement.property.id}:${catalogueDigest(
    new TextEncoder().encode(
      JSON.stringify([
        edition.id,
        edition.context,
        definition,
        statement.id,
        statement.rezics.release,
        statement.rezics.revision,
        statement.value.content,
      ]),
    ),
  )}`;
  return {
    focus,
    address: literaryAddress({ id: edition.id, label: edition.label, locale, view: 'overview', realm, context, focus }),
  };
}
