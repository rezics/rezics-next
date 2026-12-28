import { FullOfferTitle } from '../full-offer-title';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { distinctOfferTitle } from '../offer-identity';
import type { SubjectOffer } from '../subject-offers';
import { readableSubjectOffer, subjectOfferKey, type CaptureLabel } from './model';
import type { SubjectOfferReading } from './reading';
import { OfferCaptureLabel, OfferObservedRevision, OfferPriceSummary } from './terms';

export type OfferDestination = (offer: SubjectOffer) => string;

export function SubjectOfferRows({
  offers,
  locale,
  labels,
  reading,
  destination,
}: {
  offers: readonly SubjectOffer[];
  locale: Locale;
  labels: ReadonlyMap<string, CaptureLabel>;
  reading: SubjectOfferReading;
  destination: OfferDestination;
}) {
  const inspect = m.subject_choice_inspect({}, { locale });
  const add = m.subject_choice_add({}, { locale });
  return (
    <ul className="min-w-0 divide-y border-y" aria-label={m.subject_choice_rows({}, { locale })}>
      {offers.map((offer) => {
        const readable = readableSubjectOffer(offer);
        const accessibleTitle = distinctOfferTitle(readable, offers, locale);
        const offerLabel = m.subject_choice_offer_label(
          { title: accessibleTitle, id: offer.id, revision: offer.revision },
          { locale },
        );
        const chosen = reading.selectionFor(offer);
        const full = reading.operands.length === 2 && !chosen;
        return (
          <ContentItem
            key={subjectOfferKey(offer)}
            title={offer.title}
            headingLevel={3}
            href={destination(offer)}
            primaryLinkLabel={m.subject_purchase_review_offer({ title: accessibleTitle }, { locale })}
            onClick={(event) => {
              if (!reading.current()) event.preventDefault();
            }}
            className={`[&_[data-content-item-slot=actions]]:basis-full ${offer.title.length > 40 ? '[&_h3]:line-clamp-2' : ''}`}
            metadata={
              <div className="min-w-0 space-y-2">
                <OfferPriceSummary offer={offer} locale={locale} />
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <OfferObservedRevision peers={offers} offer={offer} locale={locale} selectionLabel={chosen?.label} />
                  <OfferCaptureLabel label={labels.get(subjectOfferKey(offer))} locale={locale} />
                </div>
                {readable.contentEdition ? (
                  <p className="break-words text-sm [overflow-wrap:anywhere]">
                    {m.benefit_licence({}, { locale })}: {readable.contentEdition.source.licence}
                  </p>
                ) : (
                  !readable.contentPost && (
                    <p className="text-sm text-muted-foreground">{m.rw_buyer_missing_terms({}, { locale })}</p>
                  )
                )}
              </div>
            }
            actions={
              <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-1 [&>button]:justify-start">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ui-control-sm text-start"
                  aria-label={`${inspect} · ${offerLabel}`}
                  aria-expanded={reading.inspected(offer)}
                  aria-controls={reading.inspected(offer) ? reading.id : undefined}
                  onClick={(event) => reading.inspect(offer, event.currentTarget)}
                >
                  {inspect}
                </Button>
                {offers.length > 1 && (
                  <Button
                    type="button"
                    variant={chosen ? 'secondary' : 'outline'}
                    size="sm"
                    className="ui-control-sm text-start"
                    aria-label={chosen?.removeLabel ?? `${add} · ${offerLabel}`}
                    aria-pressed={!!chosen}
                    disabled={full}
                    onClick={(event) => reading.toggle(offer, event.currentTarget)}
                  >
                    {chosen?.remove ?? add}
                  </Button>
                )}
                {offer.title.length > 40 && <FullOfferTitle title={offer.title} locale={locale} />}
              </div>
            }
          />
        );
      })}
    </ul>
  );
}
