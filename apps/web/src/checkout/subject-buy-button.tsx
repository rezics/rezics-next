import { Menu } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { purchaseDestination, type PurchaseChannel } from '../subject/purchase-channel';
import { capturedBenefit, hasPurchaseTerms } from './benefit';
import { UUID } from './price';
import { capturedPageLabels, offerReviewHref, subjectOfferKey } from './subject-offer-review/model';
import { OfferCaptureLabel, OfferObservedRevision, OfferPriceSummary } from './subject-offer-review/terms';
import type { SubjectOffer } from './subject-offers';

const row =
  'flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg p-3 text-start text-sm wrap-anywhere hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
const primary = 'h-auto min-h-11 min-w-0 flex-1 shrink rounded-e-none whitespace-normal wrap-anywhere';

/** Only the currently admitted discovery page supplies native offers. Navigation never submits an order. */
export function SubjectBuyButton({
  locale,
  offers,
  channels,
  current,
}: {
  locale: Locale;
  offers: readonly SubjectOffer[];
  channels: readonly PurchaseChannel[];
  current?: (() => boolean) | undefined;
}) {
  const native = offers.filter(
    (offer) =>
      UUID.test(offer.id) &&
      hasPurchaseTerms(offer.moneyUnit, offer.taxBehavior, capturedBenefit(offer.contentEdition, offer.targetSubjectId)),
  );
  const external = channels.flatMap(({ platform, url, market, language, itemId }, index) => {
    const destination = purchaseDestination(url);
    if (!destination || !platform.trim()) return [];
    return [
      <a key={index} className={row} href={destination.href} rel="noreferrer noopener nofollow ugc">
        <span className="grid min-w-0 gap-1">
          <bdi className="font-semibold">{platform}</bdi>
          {(market || language || itemId) && <bdi>{[market, language, itemId].filter(Boolean).join(' · ')}</bdi>}
          <bdi dir="ltr" className="text-muted-foreground">
            {destination.host}
          </bdi>
        </span>
        <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
      </a>,
    ];
  });
  if (!native.length && !external.length) return null;
  const buy = m.offer_buy({}, { locale });
  const title = m.subject_purchase_channels({}, { locale });
  const nativeTitle = m.subject_purchase_native({}, { locale });
  const single = native.length === 1 ? native[0] : undefined;
  const labels = capturedPageLabels(native);
  const check = (event: MouseEvent<HTMLAnchorElement>) => {
    if (current && !current()) event.preventDefault();
  };
  const options = (includeStores: boolean) => (
    <div className="grid min-w-0 divide-y">
      {native.map((offer) => (
        <a key={offer.id} href={offerReviewHref(offer, locale)} onClick={check} className={row}>
          <div className="min-w-0 space-y-1">
            <span className="font-semibold">REZICS</span>
            <p>
              <bdi>{offer.title}</bdi>
            </p>
            <OfferCaptureLabel label={labels.get(subjectOfferKey(offer))} locale={locale} />
            {native.length > 1 && <OfferObservedRevision offer={offer} locale={locale} />}
            <OfferPriceSummary offer={offer} locale={locale} />
          </div>
        </a>
      ))}
      {includeStores && external}
    </div>
  );
  return (
    <ButtonGroup data-slot="subject-buy" aria-label={title} className="w-44 max-w-full in-data-[book-lead]:w-full">
      {single ? (
        <a
          data-slot="button"
          href={offerReviewHref(single, locale)}
          onClick={check}
          className={buttonVariants({ className: primary })}
          aria-label={nativeTitle}
        >
          {buy}
        </a>
      ) : (
        <Menu
          title={native.length ? nativeTitle : title}
          closeOnNavigation
          trigger={
            <Button type="button" className={primary}>
              {buy}
            </Button>
          }
          content={options(!native.length)}
        />
      )}
      <Menu
        title={title}
        closeOnNavigation
        trigger={
          <Button
            type="button"
            aria-label={title}
            className="h-auto min-h-11 w-11 shrink-0 rounded-s-none before:absolute before:inset-y-2 before:start-0 before:w-px before:bg-primary-foreground/40 relative"
          >
            <ChevronDown aria-hidden="true" className="size-4" />
          </Button>
        }
        content={options(true)}
      />
    </ButtonGroup>
  );
}
