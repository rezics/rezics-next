import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { subjectOfferKey, type CaptureLabel } from './model';
import type { SubjectOfferReading } from './reading';
import type { OfferDestination } from './rows';
import { OfferObservedRevision, OfferReviewLink, OfferTermsReading } from './terms';

export function SubjectOfferInspection({
  comparable,
  reading,
  locale,
  labels,
  destination,
}: {
  comparable: boolean;
  reading: SubjectOfferReading;
  locale: Locale;
  labels: ReadonlyMap<string, CaptureLabel>;
  destination: OfferDestination;
}) {
  const mode = reading.mode;
  if (mode?.kind !== 'inspect' || !reading.current()) return null;
  const { offer, trigger } = mode.operand;
  const chosen = reading.selectionFor(offer);
  const full = reading.operands.length === 2 && !chosen;
  return (
    <section
      id={reading.id}
      data-offer-inspection=""
      aria-labelledby={`${reading.id}-heading`}
      className="min-w-0 space-y-6 border-t border-border pt-5 [overflow-wrap:anywhere]"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          reading.close();
        }
      }}
    >
      <header className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            {m.subject_choice_inspect_heading({}, { locale })}
          </p>
          <Button className="ui-control" type="button" variant="outline" onClick={reading.close}>
            {m.subject_choice_close({}, { locale })}
          </Button>
        </div>
        <h2
          id={`${reading.id}-heading`}
          ref={reading.heading}
          tabIndex={-1}
          className="scroll-mt-24 whitespace-pre-wrap break-words text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {offer.title}
        </h2>
        <OfferObservedRevision offer={offer} locale={locale} selectionLabel={chosen?.label} />
      </header>
      <OfferTermsReading offer={offer} label={labels.get(subjectOfferKey(offer))} locale={locale} />
      <div className="min-w-0 space-y-3 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          {comparable && (
            <Button
              type="button"
              variant="outline"
              className="ui-control text-start"
              aria-label={chosen?.removeLabel}
              aria-pressed={!!chosen}
              disabled={full}
              onClick={() => reading.toggle(offer, trigger)}
            >
              {chosen?.remove ?? m.subject_choice_add({}, { locale })}
            </Button>
          )}
          <OfferReviewLink offer={offer} href={destination(offer)} locale={locale} current={reading.current} />
        </div>
        {full && <p className="max-w-prose text-sm text-muted-foreground">{m.subject_choice_full({}, { locale })}</p>}
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {m.subject_choice_review_meaning({}, { locale })}
        </p>
      </div>
    </section>
  );
}
