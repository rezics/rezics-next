import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

type OfferPurchaseWorkspaceProps = {
  idempotencyKey: string;
  back: ReactNode;
  sources: ReactNode;
  productIdentity: ReactNode;
  priceHeading: string;
  priceDecision: ReactNode;
  revision: string;
  benefitReview: ReactNode;
  supportingDetails: ReactNode;
  fullTitlesOpen: boolean;
  onFullTitlesOpenChange: (open: boolean) => void;
};

/** Purchase layout only. Offer state and every acquisition decision stay with its owner. */
export function OfferPurchaseWorkspace({
  idempotencyKey,
  back,
  sources,
  productIdentity,
  priceHeading,
  priceDecision,
  revision,
  benefitReview,
  supportingDetails,
  fullTitlesOpen,
  onFullTitlesOpenChange,
}: OfferPurchaseWorkspaceProps) {
  const panelId = useId();
  const panelRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const priceHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (fullTitlesOpen && !panel.open) panel.showModal();
    else if (!fullTitlesOpen && panel.open) panel.close();
  }, [fullTitlesOpen]);

  function restoreFocus() {
    const opener = openerRef.current;
    if (opener?.isConnected) opener.focus();
    else if (priceHeadingRef.current?.isConnected) priceHeadingRef.current.focus();
  }

  return (
    <article
      className="@container/buyer mx-auto w-full max-w-5xl min-w-0 wrap-anywhere text-foreground"
      data-idempotency-key={idempotencyKey}
    >
      {back && <div className="mb-4">{back}</div>}
      <div className="grid min-w-0 items-start gap-3 sm:gap-5 @min-[48rem]/buyer:grid-cols-[minmax(0,1.35fr)_minmax(19rem,1fr)] @min-[48rem]/buyer:gap-x-10">
        <div className="min-w-0 space-y-3 sm:space-y-5">
          {productIdentity}
          {supportingDetails && (
            <Button
              type="button"
              variant="link"
              className="ui-control px-0 text-sm"
              aria-haspopup="dialog"
              aria-expanded={fullTitlesOpen}
              aria-controls={panelId}
              onClick={(event) => {
                openerRef.current = event.currentTarget;
                onFullTitlesOpenChange(true);
              }}
            >
              {m.offer_full_titles()}
            </Button>
          )}
          {benefitReview}
        </div>

        <section
          data-slot="offer-decision"
          aria-labelledby={`${panelId}-price`}
          className="min-w-0 space-y-3 rounded-xl bg-muted/50 p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <h2
              id={`${panelId}-price`}
              ref={priceHeadingRef}
              tabIndex={-1}
              className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {priceHeading}
            </h2>
            <p>{revision}</p>
          </div>
          {priceDecision}
        </section>
      </div>

      {supportingDetails && (
        <dialog
          ref={panelRef}
          id={panelId}
          aria-labelledby={`${panelId}-title`}
          className="m-auto max-h-[min(88dvh,48rem)] w-[min(42rem,calc(100%-2rem))] max-w-none overflow-y-auto rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault();
            onFullTitlesOpenChange(false);
          }}
          onClose={() => {
            onFullTitlesOpenChange(false);
            restoreFocus();
          }}
        >
          <div className="space-y-5 p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <h2 id={`${panelId}-title`} className="text-xl font-semibold">
                {m.offer_full_titles()}
              </h2>
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                onClick={() => onFullTitlesOpenChange(false)}
              >
                {m.library_destination_close()}
              </Button>
            </div>
            {supportingDetails}
          </div>
        </dialog>
      )}
      {sources}
    </article>
  );
}
