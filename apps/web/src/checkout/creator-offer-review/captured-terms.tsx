import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import type { ContentEditionTerms } from '../benefit';
import { formatMinorAmount } from '../money';
import { recordedMoneyUnit } from '../money-schema';

/** The sanitized terms shared by public discovery and private owned-offer reading. */
type CapturedOffer = {
  id: string;
  revision: number;
  targetSubjectId: string;
  currency: string;
  unitAmountMinor: number;
  moneyUnit?: unknown;
  contentEdition: ContentEditionTerms | null;
};

/** Only sanitized, already admitted captured terms. This component has no reader or catalogue port. */
export function CapturedOfferTerms({
  offer,
  headingId,
  locale = getLocale(),
  origin = 'owned',
}: {
  offer: CapturedOffer;
  headingId?: string;
  locale?: Locale;
  origin?: 'owned' | 'public';
}) {
  const terms = offer.contentEdition;
  if (terms === null) {
    return (
      <section className="min-w-0 space-y-4" aria-label={m.creator_inspect_terms_heading({}, { locale })}>
        <h3
          id={headingId}
          tabIndex={-1}
          className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.creator_inspect_unknown_heading({}, { locale })}
        </h3>
        <p className="max-w-prose leading-relaxed">
          {origin === 'public'
            ? m.subject_choice_unknown_meaning({}, { locale })
            : m.creator_inspect_unknown_meaning({}, { locale })}
        </p>
        <p className="max-w-prose text-sm text-muted-foreground">
          {m.creator_inspect_unknown_licence({}, { locale })} {m.creator_inspect_unknown_quantity({}, { locale })}
        </p>
      </section>
    );
  }
  return (
    <section className="@container min-w-0 space-y-5" aria-label={m.creator_inspect_terms_heading({}, { locale })}>
      <h3
        id={headingId}
        tabIndex={-1}
        className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.creator_inspect_terms_heading({}, { locale })}
      </h3>
      <dl className="grid min-w-0 gap-4 @min-[32rem]:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <dt className="font-semibold">{m.creator_inspect_licence_label({}, { locale })}</dt>
          <dd className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
            {terms.source.licence}
          </dd>
        </div>
        <div className="min-w-0 space-y-2">
          <dt className="font-semibold">{m.creator_inspect_delivery_label({}, { locale })}</dt>
          <dd className="text-sm leading-relaxed">{m.creator_inspect_delivery_meaning({}, { locale })}</dd>
        </div>
        <div className="min-w-0 space-y-2">
          <dt className="font-semibold">{m.creator_inspect_acquisition_label({}, { locale })}</dt>
          <dd className="text-sm leading-relaxed">{m.creator_inspect_acquisition_meaning({}, { locale })}</dd>
        </div>
        <div className="min-w-0 space-y-2">
          <dt className="font-semibold">{m.creator_inspect_quantity_label({}, { locale })}</dt>
          <dd className="text-lg font-medium tabular-nums">{terms.quantity}</dd>
        </div>
      </dl>
    </section>
  );
}

/** Long identifiers and opaque references are a separate optional reading layer. */
export function CapturedOfferReferences({
  offer,
  summaryId,
  locale = getLocale(),
}: {
  offer: CapturedOffer;
  summaryId?: string;
  locale?: Locale;
}) {
  const terms = offer.contentEdition;
  const unit = recordedMoneyUnit(offer);
  const price = formatMinorAmount(locale, offer.currency, offer.unitAmountMinor, unit);
  const summary = formatMinorAmount(locale, offer.currency, offer.unitAmountMinor, unit, 'summary');
  return (
    <details className="min-w-0 border-t border-border pt-2">
      <NativeDisclosureSummary
        id={summaryId}
        className="cursor-pointer content-center font-medium underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {m.creator_inspect_references_heading({}, { locale })}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 pb-4">
        <dl className="min-w-0 space-y-4 text-sm [&_dd]:mt-1 [&_dd]:break-words [&_dd]:[overflow-wrap:anywhere] [&_dt]:font-medium">
          <div>
            <dt>{m.creator_offers_offer_id({}, { locale })}</dt>
            <dd>
              <code>{offer.id}</code>
            </dd>
          </div>
          <div>
            <dt>{m.creator_offers_offer_revision({}, { locale })}</dt>
            <dd>
              <code>{offer.revision}</code>
            </dd>
          </div>
          {price && price !== summary && (
            <div>
              <dt>{m.creator_inspect_price_label({}, { locale })}</dt>
              <dd className="tabular-nums">{price}</dd>
            </div>
          )}
          <div>
            <dt>{m.creator_inspect_subject_reference({}, { locale })}</dt>
            <dd>
              <code>{offer.targetSubjectId}</code>
            </dd>
          </div>
          {terms !== null && (
            <>
              <div>
                <dt>{m.creator_offers_edition_locator({}, { locale })}</dt>
                <dd>
                  <code>{`${terms.benefit.resource.route}/${terms.benefit.resource.id}`}</code>
                </dd>
              </div>
              <div>
                <dt>{m.creator_inspect_revision_reference({}, { locale })}</dt>
                <dd>
                  <code>{terms.benefit.version.revisionId}</code>
                </dd>
              </div>
              <div>
                <dt>{m.creator_inspect_hash_label({}, { locale })}</dt>
                <dd>
                  <code>{terms.benefit.version.sha256}</code>
                </dd>
              </div>
              <div>
                <dt>{m.creator_inspect_sale_reference({}, { locale })}</dt>
                <dd>
                  <code>{terms.saleTermsReference}</code>
                </dd>
              </div>
              <div>
                <dt>{m.creator_inspect_creator_reference({}, { locale })}</dt>
                <dd>
                  <code>{terms.creatorAccountId}</code>
                </dd>
              </div>
              <div>
                <dt>{m.creator_inspect_action_reference({}, { locale })}</dt>
                <dd>
                  <code>{terms.benefit.action}</code>
                </dd>
              </div>
            </>
          )}
        </dl>
        {terms !== null && (
          <p className="max-w-prose text-sm leading-relaxed">{m.creator_inspect_hash_meaning({}, { locale })}</p>
        )}
      </div>
    </details>
  );
}
