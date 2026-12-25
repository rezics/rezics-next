import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { CreatorOffer } from './creator-offers';
import type { CreatorOfferReading } from './creator-offer-reading';
import { CapturedOfferReferences, CapturedOfferTerms } from './creator-offer-review/captured-terms';
import { ChangedOfferReview, OfferObservationSummary } from './creator-offer-review/changed-offer';
import { offerDifferences } from './creator-offer-review/observation';
import { formatMinorAmount } from './money';
import { recordedMoneyUnit, recordedTaxBehavior } from './money-schema';
import { CreatorOfferWorkspacePanel } from './creator-offer-workspace';

/** The inspection trigger and original management controls remain connected in the same keyed row. */
export function CreatorOfferInspectionTrigger({
  offer,
  reading,
}: {
  offer: CreatorOffer;
  reading: CreatorOfferReading;
}) {
  return (
    <Button
      type="button"
      variant={reading.selected(offer) ? 'default' : 'outline'}
      className="ui-control text-center"
      aria-label={m.creator_inspect_trigger_label({ title: offer.title, id: offer.id, revision: offer.revision })}
      aria-expanded={reading.selected(offer)}
      aria-controls={reading.inspectionId}
      onClick={(event) => reading.select(offer, event.currentTarget)}
    >
      {m.creator_inspect_open()}
    </Button>
  );
}

export function CreatorOfferInspection({
  reading,
  locale,
  restartHref,
  reference,
  retained,
  managementAvailable,
  offerPageAvailable,
}: {
  reading: CreatorOfferReading;
  locale: string;
  restartHref: string;
  reference: string | undefined;
  retained: CreatorOffer | undefined;
  managementAvailable: boolean;
  offerPageAvailable: boolean;
}) {
  const offer = reading.observed;
  const status = reading.status;
  if (!offer || !status || !reading.current()) return null;
  const retainedDifferences = retained?.id === offer.id ? offerDifferences(retained, offer) : [];
  const originalCommand = retainedDifferences.length ? retained : null;
  // Public navigation is offered only for an unchanged active observation of this received page.
  const publicActive = status.kind === 'same' && offer.state === 'active';
  const publicHref = offerPageAvailable && publicActive ? `/${locale}/offers/${offer.id}` : null;
  // Untouched controls follow the received row. A draft or retry keeps its own exact observation.
  const managementOffer = retained ?? (status.kind === 'same' ? offer : null);
  const canManage = managementAvailable && managementOffer?.state === 'active';
  const amount = formatMinorAmount(
    locale,
    offer.currency,
    offer.unitAmountMinor,
    recordedMoneyUnit(offer),
    'summary-with-code',
  );
  return (
    <section
      id={reading.inspectionId}
      aria-labelledby={`${reading.inspectionId}-heading`}
      className="min-w-0 border-t pt-5 xl:sticky xl:top-20 xl:scroll-mt-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:pe-2 xl:pb-2 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0 [&_h3]:scroll-mt-24 [&_summary]:scroll-mt-24"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          reading.close();
        }
      }}
    >
      <CreatorOfferWorkspacePanel className="space-y-6">
        <header className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-sm font-medium text-muted-foreground">{m.creator_inspect_heading()}</p>
            <Button className="ui-control" type="button" variant="outline" onClick={() => reading.close()}>
              {m.creator_inspect_close()}
            </Button>
          </div>
          <h2
            id={`${reading.inspectionId}-heading`}
            ref={reading.heading}
            tabIndex={-1}
            className="scroll-mt-40 break-words text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {offer.title}
          </h2>
          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm [&_dt]:text-muted-foreground">
            <div className="flex items-center gap-2">
              <dt>{m.creator_offers_offer_id()}</dt>
              <dd className="font-mono text-xs">{reference ?? shortenIdentifier(offer.id)}</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt>{m.creator_offers_offer_revision()}</dt>
              <dd className="tabular-nums">{offer.revision}</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt>{m.creator_inspect_status_label()}</dt>
              <dd>{offer.state === 'active' ? m.creator_offers_active() : m.creator_offers_delisted()}</dd>
            </div>
          </dl>
        </header>

        <ChangedOfferReview
          retained={!!retained}
          managementAvailable={managementAvailable}
          observed={offer}
          status={status}
          locale={locale}
          restartHref={restartHref}
          review={reading.reviewCurrent}
        />

        <section className="min-w-0 space-y-1 border-t pt-4" aria-label={m.creator_inspect_price_heading()}>
          <h3 className="text-sm font-medium text-muted-foreground">{m.creator_inspect_price_heading()}</h3>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-xl font-semibold tabular-nums">{amount ?? m.creator_offers_amount_unavailable()}</p>
            <p className="text-sm">
              {recordedTaxBehavior(offer) === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
            </p>
          </div>
        </section>

        <CapturedOfferTerms offer={offer} />
        <CapturedOfferReferences offer={offer} />

        {(originalCommand || canManage || publicActive) && (
          <section className="min-w-0 space-y-4 border-t pt-4" aria-label={m.creator_inspect_return_heading()}>
            {originalCommand && (
              <div className="@container/summary min-w-0 space-y-3">
                <h3 className="text-lg font-semibold">{m.creator_inspect_command_original()}</h3>
                <OfferObservationSummary
                  offer={originalCommand}
                  locale={locale}
                  original
                  differences={retainedDifferences}
                />
                <CapturedOfferReferences offer={originalCommand} />
              </div>
            )}
            <div className="flex min-w-0 flex-wrap items-baseline gap-3">
              {canManage && (
                <Button type="button" className="ui-control text-center" onClick={reading.focusManagement}>
                  {m.creator_inspect_go_management()}
                </Button>
              )}
              {publicHref ? (
                <a
                  href={publicHref}
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'ui-control',
                  })}
                >
                  {m.creator_inspect_public_offer()}
                </a>
              ) : publicActive ? (
                <p className="text-sm text-muted-foreground">{m.creator_inspect_public_withheld()}</p>
              ) : null}
            </div>
          </section>
        )}
      </CreatorOfferWorkspacePanel>
    </section>
  );
}
