import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CapturedOfferReferences, CapturedOfferTerms } from '../creator-offer-review/captured-terms';
import { offerScope } from '../offer-identity';
import { formatMinorAmount } from '../money';
import type { SubjectOffer } from '../subject-offers';
import { readableSubjectOffer, type CaptureLabel } from './model';

export function OfferCaptureLabel({ label, locale }: { label: CaptureLabel | undefined; locale: Locale }) {
  if (!label) return null;
  return (
    <p className="text-sm font-medium" data-offer-capture-label="">
      {m.subject_choice_capture({ edition: label.edition, version: label.version }, { locale })}
    </p>
  );
}

export function OfferObservedRevision({
  offer,
  locale,
  peers = [],
  selectionLabel,
}: {
  offer: SubjectOffer;
  locale: Locale;
  peers?: readonly SubjectOffer[];
  selectionLabel?: string | undefined;
}) {
  const revision = m.subject_choice_revision({ revision: offer.revision }, { locale });
  if (selectionLabel) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums">
        <strong className="text-foreground">{selectionLabel}</strong>
        <span className="text-muted-foreground">{revision}</span>
      </p>
    );
  }
  const scope = offerScope(readableSubjectOffer(offer), peers, locale);
  return (
    <p className="text-sm tabular-nums">
      {scope && (
        <>
          <strong>{scope}</strong> ·{' '}
        </>
      )}
      {revision}
    </p>
  );
}

/** One canonical destination, without a cursor, receipt or consent from this discovery page. */
export function OfferReviewLink({
  offer,
  href,
  locale,
  current,
}: {
  offer: SubjectOffer;
  href: string;
  locale: Locale;
  current: () => boolean;
}) {
  return (
    <a
      href={href}
      className={buttonVariants({ className: 'ui-control text-start' })}
      aria-label={m.subject_choice_review_label(
        { title: offer.title, revision: offer.revision, id: offer.id },
        { locale },
      )}
      onClick={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      {m.subject_purchase_review({}, { locale })}
    </a>
  );
}

/** Show the recorded price, never a computed total. The currency code distinguishes offers across markets. */
export function OfferPriceSummary({ offer, locale }: { offer: SubjectOffer; locale: Locale }) {
  const price = formatMinorAmount(locale, offer.currency, offer.unitAmountMinor, offer.moneyUnit, 'summary-with-code');
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <span className="text-base font-semibold tabular-nums text-foreground" data-offer-recorded-price="">
        {price ?? m.subject_purchase_price_unknown({}, { locale })}
      </span>
      <span className="text-muted-foreground">
        {offer.taxBehavior === 'exclusive'
          ? m.commerce_before_tax({}, { locale })
          : m.commerce_tax_unknown({}, { locale })}
      </span>
    </p>
  );
}

export function OfferTermsReading({
  offer,
  label,
  locale,
}: {
  offer: SubjectOffer;
  label: CaptureLabel | undefined;
  locale: Locale;
}) {
  const readable = readableSubjectOffer(offer);
  return (
    <div className="min-w-0 space-y-4" data-offer-terms="">
      <OfferPriceSummary offer={offer} locale={locale} />
      <OfferCaptureLabel label={label} locale={locale} />
      <CapturedOfferTerms offer={readable} locale={locale} />
      <CapturedOfferReferences offer={readable} locale={locale} />
    </div>
  );
}
