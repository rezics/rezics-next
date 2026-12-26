import { ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import type { ContentEditionTerms, ContentPostTerms } from '../benefit';
import { recordedMoneyUnit, recordedTaxBehavior } from '../money-schema';

/** The sanitized terms shared by public discovery and private owned-offer reading. */
type CapturedOffer = {
  id: string;
  revision: number;
  targetSubjectId: string;
  currency: string;
  unitAmountMinor: number;
  moneyUnit?: unknown;
  taxBehavior?: unknown;
  contentEdition: ContentEditionTerms | null;
  contentPost: ContentPostTerms | null;
};

export function CapturedAccessTerms({ locale = getLocale(), post = false }: { locale?: Locale; post?: boolean }) {
  return (
    <>
      {' '}
      <div className="min-w-0 space-y-2">
        <dt className="font-semibold">{m.creator_inspect_delivery_label({}, { locale })}</dt>
        <dd className="text-sm leading-relaxed">
          {post ? m.benefit_post_scope({}, { locale }) : m.creator_inspect_delivery_meaning({}, { locale })}
        </dd>
      </div>
      <div className="min-w-0 space-y-2">
        <dt className="font-semibold">{m.creator_inspect_acquisition_label({}, { locale })}</dt>
        <dd className="text-sm leading-relaxed">{m.creator_inspect_acquisition_meaning({}, { locale })}</dd>
      </div>
    </>
  );
}

/** Only sanitized, already admitted captured terms. This component has no reader or catalogue port. */
export function CapturedOfferTerms({ offer, locale = getLocale() }: { offer: CapturedOffer; locale?: Locale }) {
  const terms = offer.contentEdition ?? offer.contentPost ?? null;
  if (terms === null) {
    return (
      <section className="min-w-0 space-y-4" aria-label={m.creator_inspect_terms_heading({}, { locale })}>
        <h3 className="text-lg font-semibold">{m.creator_inspect_unknown_heading({}, { locale })}</h3>
        <p className="max-w-prose text-sm text-muted-foreground">
          {m.creator_inspect_unknown_licence({}, { locale })} {m.creator_inspect_unknown_quantity({}, { locale })}
        </p>
      </section>
    );
  }
  return (
    <section className="@container min-w-0 space-y-5" aria-label={m.creator_inspect_terms_heading({}, { locale })}>
      <h3 className="text-lg font-semibold">{m.creator_inspect_terms_heading({}, { locale })}</h3>
      <dl className="grid min-w-0 gap-4 @min-[32rem]:grid-cols-2">
        {terms.delivery === 'fixed-content-edition' && (
          <div className="min-w-0 space-y-2">
            <dt className="font-semibold">{m.creator_inspect_licence_label({}, { locale })}</dt>
            <dd className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
              {terms.source.licence}
            </dd>
          </div>
        )}
        <CapturedAccessTerms locale={locale} post={terms.delivery === 'eligible-post-revisions'} />
        <div className="min-w-0 space-y-2">
          <dt className="font-semibold">{m.creator_inspect_quantity_label({}, { locale })}</dt>
          <dd className="text-lg font-medium tabular-nums">{terms.quantity}</dd>
        </div>
      </dl>
    </section>
  );
}

/** Keep the exact recorded price, unit and references together for each version. */
export function CapturedOfferReferences({ offer, locale = getLocale() }: { offer: CapturedOffer; locale?: Locale }) {
  const terms = offer.contentEdition ?? offer.contentPost ?? null;
  const unit = recordedMoneyUnit(offer);
  return (
    <details className="@container min-w-0 border-t border-border pt-2">
      <NativeDisclosureSummary className="cursor-pointer content-center font-medium underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {m.creator_inspect_references_heading({}, { locale })}
      </NativeDisclosureSummary>
      <dl className="grid min-w-0 gap-4 pb-4 text-sm @min-[30rem]:grid-cols-2 [&_dd]:mt-1 [&_dd]:break-words [&_dd]:[overflow-wrap:anywhere] [&_dt]:font-medium">
        <div>
          <dt>{m.creator_offers_offer_id({}, { locale })}</dt>
          <dd>
            <ResourceIdentifier
              full
              label={m.creator_offers_offer_id({}, { locale })}
              value={offer.id}
              locale={locale}
            />
          </dd>
        </div>
        <div>
          <dt>{m.creator_offers_offer_revision({}, { locale })}</dt>
          <dd>
            <code>{offer.revision}</code>
          </dd>
        </div>
        <div>
          <dt>{m.subject_choice_raw_amount({}, { locale })}</dt>
          <dd>
            <code>{offer.unitAmountMinor}</code>
          </dd>
        </div>
        <div>
          <dt>{m.subject_choice_currency({}, { locale })}</dt>
          <dd>
            <code>{offer.currency}</code>
          </dd>
        </div>
        <div>
          <dt>{m.subject_choice_recorded_unit({}, { locale })}</dt>
          <dd>
            {unit ? (
              <code>{`${unit.system} · ${unit.factsVersion} · ${unit.exponent}`}</code>
            ) : (
              m.subject_choice_unit_unknown({}, { locale })
            )}
          </dd>
        </div>
        <div>
          <dt>{m.subject_choice_raw_tax({}, { locale })}</dt>
          <dd>
            <code>{recordedTaxBehavior(offer) ?? m.subject_choice_not_recorded({}, { locale })}</code>
          </dd>
        </div>
        <div>
          <dt>{m.creator_inspect_subject_reference({}, { locale })}</dt>
          <dd>
            <ResourceIdentifier
              full
              label={m.creator_inspect_subject_reference({}, { locale })}
              value={offer.targetSubjectId}
              locale={locale}
            />
          </dd>
        </div>
        {terms !== null && (
          <>
            <div>
              <dt>
                {terms.delivery === 'fixed-content-edition'
                  ? m.creator_offers_edition_locator({}, { locale })
                  : m.benefit_post_id({}, { locale })}
              </dt>
              <dd>
                <ResourceIdentifier
                  full
                  value={`${terms.benefit.resource.route}/${terms.benefit.resource.id}`}
                  locale={locale}
                  label={
                    terms.delivery === 'fixed-content-edition'
                      ? m.creator_offers_edition_locator({}, { locale })
                      : m.benefit_post_id({}, { locale })
                  }
                />
              </dd>
            </div>
            {terms.delivery === 'fixed-content-edition' && (
              <>
                <div>
                  <dt>{m.creator_inspect_revision_reference({}, { locale })}</dt>
                  <dd>
                    <ResourceIdentifier
                      full
                      label={m.creator_inspect_revision_reference({}, { locale })}
                      value={terms.benefit.version.revisionId}
                      locale={locale}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{m.creator_inspect_hash_label({}, { locale })}</dt>
                  <dd>
                    <ResourceIdentifier
                      full
                      label={m.creator_inspect_hash_label({}, { locale })}
                      value={terms.benefit.version.sha256}
                      locale={locale}
                    />
                  </dd>
                </div>
              </>
            )}
            <div>
              <dt>{m.creator_inspect_sale_reference({}, { locale })}</dt>
              <dd>
                <ResourceIdentifier
                  full
                  label={m.creator_inspect_sale_reference({}, { locale })}
                  value={terms.saleTermsReference}
                  locale={locale}
                />
              </dd>
            </div>
            <div>
              <dt>{m.creator_inspect_creator_reference({}, { locale })}</dt>
              <dd>
                <ResourceIdentifier
                  full
                  label={m.creator_inspect_creator_reference({}, { locale })}
                  value={terms.creatorAccountId}
                  locale={locale}
                />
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
    </details>
  );
}
