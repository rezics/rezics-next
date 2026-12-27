import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { BuyerLink } from './buyer-layout';
import { useLayoutEffect, useRef, useState } from 'react';
import { useBuyerCurrentOrigin, type BuyerCurrentOrigin } from './buyer-current-origin';
import { m } from '../paraglide/messages.js';
import type { OfferPageData } from './offer';
import { PageHeading } from '../shell/page-heading';
import { CoverSources } from '../shell/cover-credit';
import { SubjectCover } from './subject-cover';
import { BenefitDetails } from './benefit-details';
import { PublicCredit } from '../identity/public-credit';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { hasPurchaseTerms } from './benefit';
import { formatMinorAmount } from './money';
import { createOfferRequest, type AcquisitionProblem } from './offer-recovery';
import { OfferPurchaseWorkspace } from './offer-purchase-workspace';

type Phase = 'ready' | 'submitting' | 'retry' | 'retrying' | 'terms-changed' | 'unavailable' | 'closed' | 'existing';
type Authority = ReturnType<typeof useBuyerCurrentOrigin>;

function purchaseNote(phase: Phase, existing: AcquisitionProblem | null, termsKnown: boolean) {
  if (existing)
    return existing.code === 'benefit_already_owned' ? m.offer_already_owned() : m.offer_acquisition_pending();
  if (phase === 'terms-changed') return m.offer_terms_changed();
  if (phase === 'unavailable') return m.offer_unavailable();
  if (phase === 'retry') return m.offer_retry_note();
  if (phase === 'retrying') return m.offer_retrying();
  if (phase === 'closed') return m.offer_start_closed();
  if (phase === 'submitting') return m.rw_buyer_starting();
  return termsKnown ? null : m.rw_buyer_missing_terms();
}

export function OfferPage({ offer }: { offer: OfferPageData }) {
  const address = JSON.stringify([offer.id, getLocale()]);
  const authority = useBuyerCurrentOrigin(
    'order.create',
    address,
    address,
    (pathname) => pathname.match(/(?:^|\/)offers\/([^/]+)\/?$/)?.[1] === offer.id,
  );
  return (
    <OfferPurchase key={authority.intent.id} observedOffer={offer} authority={authority} origin={authority.origin} />
  );
}

function OfferPurchase({
  observedOffer,
  authority,
  origin,
}: {
  observedOffer: OfferPageData;
  authority: Authority;
  origin: BuyerCurrentOrigin;
}) {
  const submittedOffer = useRef<OfferPageData | null>(null);
  const pendingOrigin = useRef<BuyerCurrentOrigin | null>(null);
  const submission = useRef<ReturnType<typeof createOfferRequest> | null>(null);
  const offer = submittedOffer.current ?? observedOffer;
  const [submissionPhase, setPhase] = useState<Phase>('ready');
  const submitting = submissionPhase === 'submitting' || submissionPhase === 'retrying';
  const phase = submittedOffer.current
    ? submitting && !pendingOrigin.current?.isCurrent()
      ? 'retry'
      : submissionPhase
    : offer.state === 'delisted'
      ? 'unavailable'
      : 'ready';
  const [existing, setExisting] = useState<AcquisitionProblem | null>(null);
  const [fullTitlesOpen, setFullTitlesOpen] = useState(false);
  const separateTitle = offer.title !== offer.subject.subject.title;
  const longTitles = offer.title.length > 40 || offer.subject.subject.title.length > 40;
  const titles = useRef<HTMLDivElement>(null);
  const subjectTitle = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(true);
  useLayoutEffect(() => {
    const group = titles.current;
    if (!group || !longTitles || fullTitlesOpen) return;
    const measure = () => {
      if (!group.clientWidth) return;
      // Glyphs can extend a few pixels beyond the line box even when the whole title fits.
      setClipped(
        [...Array.from(group.children), ...(subjectTitle.current ? [subjectTitle.current] : [])].some(
          (title) => title.scrollHeight - title.clientHeight > parseFloat(getComputedStyle(title).lineHeight) / 2,
        ),
      );
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    if (subjectTitle.current) observer.observe(subjectTitle.current);
    return () => observer.disconnect();
  }, [offer.title, offer.subject.subject.title, longTitles, fullTitlesOpen]);
  const focusResult = useRef(false);
  const decision = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!focusResult.current || phase === 'submitting' || phase === 'retrying') return;
    focusResult.current = false;
    const panel = decision.current;
    if (!panel || pendingOrigin.current !== origin || !origin.isCurrent()) return;
    const focused = panel.ownerDocument.activeElement;
    if (focused === panel.ownerDocument.body || (panel.contains(focused) && focused?.tagName === 'BUTTON')) {
      panel.querySelector<HTMLElement>('[role="status"]')?.focus();
    }
  }, [phase, origin]);
  const price =
    formatMinorAmount(getLocale(), offer.currency, offer.unitAmountMinor, offer.moneyUnit, 'summary') ?? offer.price;
  const termsKnown = hasPurchaseTerms(offer.moneyUnit, offer.taxBehavior, offer.benefit);
  const canStart =
    authority.admitted &&
    (authority.state === 'signed-out' ||
      (authority.state === 'signed-in' &&
        Boolean(authority.subject) &&
        (submission.current !== null || Boolean(authority.csrfToken))));

  async function start(keyboard: boolean) {
    if (
      (!origin.isCurrent() && !origin.isPublic()) ||
      !canStart ||
      !termsKnown ||
      (phase !== 'ready' && phase !== 'retry')
    )
      return;
    if (authority.state === 'signed-out') {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      window.location.assign(`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`);
      return;
    }
    if (!submission.current) {
      const credential = origin.credential();
      if (!credential || !authority.intent.isObserved()) return;
      // Capture consent, credentials and operands together; a refresh never replaces this intent.
      const owner = authority.intent;
      submittedOffer.current = offer;
      submission.current = createOfferRequest(
        { offerId: offer.id, expectedOfferRevision: offer.revision, idempotencyKey: offer.idempotencyKey },
        async (intent) => {
          if (!owner.isObserved()) throw new Error('Offer acquisition origin retired');
          return fetch('/checkout', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'manual',
            headers: { 'content-type': 'application/json', 'x-csrf-token': credential },
            body: JSON.stringify(intent),
          });
        },
      );
    }
    focusResult.current = keyboard;
    pendingOrigin.current = origin;
    setPhase(phase === 'retry' ? 'retrying' : 'submitting');
    const result = await submission.current(() => origin.isCurrent() && authority.intent.isObserved());
    // Dispatched writes can still commit; only their originating UI may consume the result.
    if (!origin.isCurrent()) return;
    if (!result) {
      setPhase('retry');
      return;
    }
    if (result.kind === 'checkout') {
      window.location.assign(result.url);
      return;
    }
    if (result.kind === 'order') {
      window.location.assign(localizeHref(`/orders/${encodeURIComponent(result.orderId)}`));
      return;
    }
    if (result.kind === 'existing') setExisting(result.problem);
    setPhase(result.kind);
  }

  // A local child render may run before a queued authority replacement commits.
  const currentExisting = phase === 'existing' && origin.isCurrent() ? existing : null;
  const note = purchaseNote(phase, currentExisting, termsKnown);
  const buyDisabled = !canStart || !termsKnown || phase !== 'ready';

  return (
    <OfferPurchaseWorkspace
      sources={<CoverSources cover={offer.subject.cover} locale={getLocale()} />}
      idempotencyKey={offer.idempotencyKey}
      fullTitlesOpen={fullTitlesOpen}
      onFullTitlesOpenChange={setFullTitlesOpen}
      back={
        offer.subject.href ? (
          <BuyerLink back href={offer.subject.href}>
            {separateTitle ? (
              <span ref={subjectTitle} className="line-clamp-1">
                {offer.subject.subject.title}
              </span>
            ) : (
              m.order_open_subject()
            )}
          </BuyerLink>
        ) : null
      }
      productIdentity={
        <header className="flex min-w-0 items-start gap-4 sm:gap-6">
          <SubjectCover data={offer.subject} size={offer.subject.cover ? 'sm' : 'xs'} />
          <div className="min-w-0 space-y-3">
            <div ref={titles}>
              <PageHeading
                className={`text-[1.375rem] leading-tight sm:text-3xl ${longTitles ? 'line-clamp-3' : ''}`}
              >
                {offer.title}
              </PageHeading>
            </div>
            {offer.benefit?.kind === 'mapped' && (
              <p className="text-sm leading-relaxed">
                <span className="me-2 text-muted-foreground">{m.benefit_creator()}</span>
                {offer.creatorName ? (
                  <PublicCredit name={offer.creatorName} handle={offer.creatorHandle} locale={getLocale()} />
                ) : (
                  m.benefit_creator_unavailable()
                )}
              </p>
            )}
          </div>
        </header>
      }
      priceHeading={phase === 'terms-changed' ? m.offer_previously_reviewed_price() : m.offer_price()}
      revision={m.offer_terms_revision({ revision: String(offer.revision) })}
      priceDecision={
        <div ref={decision} className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="min-w-0 max-w-full">
              <span
                className={`block font-semibold tracking-tight leading-tight text-foreground tabular-nums [overflow-wrap:anywhere] ${price.length > 24 ? 'text-xl' : 'text-4xl'}`}
              >
                {price}
              </span>
            </p>
            <dl className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm [&_dt]:sr-only [&_dd]:font-medium">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt>{m.order_currency()}</dt>
                <dd>{offer.currency.toUpperCase()}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt>{m.subject_choice_tax_label()}</dt>
                <dd className="text-muted-foreground">
                  {offer.taxBehavior === 'exclusive' ? m.commerce_before_tax() : m.commerce_tax_unknown()}
                </dd>
              </div>
            </dl>
          </div>
          {offer.benefit?.kind === 'mapped' && <p className="text-sm leading-relaxed">{m.benefit_acquisition()}</p>}
          <div className="space-y-3">
            {note && (
              <Alert role="status" tabIndex={-1} className="focus-visible:ring-2 focus-visible:ring-ring">
                <AlertDescription className="text-foreground">{note}</AlertDescription>
              </Alert>
            )}
            {currentExisting ? (
              <div
                className="space-y-1"
                onClickCapture={(event) => {
                  if (!origin.isCurrent()) event.preventDefault();
                }}
              >
                {currentExisting.entitlementId && (
                  <Button
                    className="ui-control w-full text-center"
                    nativeButton={false}
                    render={
                      <a href={localizeHref(`/entitlements/${encodeURIComponent(currentExisting.entitlementId)}`)} />
                    }
                  >
                    {m.offer_open_entitlement()}
                  </Button>
                )}
                {currentExisting.orderId && (
                  <Button
                    className="ui-control w-full text-center"
                    variant={currentExisting.entitlementId ? 'link' : 'default'}
                    nativeButton={false}
                    render={<a href={localizeHref(`/orders/${encodeURIComponent(currentExisting.orderId)}`)} />}
                  >
                    {m.offer_open_order()}
                  </Button>
                )}
              </div>
            ) : phase === 'terms-changed' ? (
              <Button
                type="button"
                className="ui-control w-full text-center"
                onClick={() => {
                  if (origin.isCurrent()) window.location.reload();
                }}
              >
                {m.offer_review_terms()}
              </Button>
            ) : phase === 'retry' || phase === 'retrying' ? (
              <Button
                type="button"
                className="ui-control w-full text-center"
                disabled={phase === 'retrying' || !canStart || !termsKnown}
                onClick={(event) => void start(event?.detail === 0)}
              >
                {m.offer_retry()}
              </Button>
            ) : phase === 'closed' ? null : (
              <Button
                type="button"
                variant={buyDisabled ? 'outline' : 'default'}
                className="ui-control w-full text-center"
                disabled={buyDisabled}
                onClick={(event) => void start(event?.detail === 0)}
              >
                {m.offer_buy()}
              </Button>
            )}
          </div>
          {price !== offer.price && (
            <NativeDisclosure label={m.subject_choice_money_references()}>
              <p className="text-muted-foreground">{offer.price}</p>
            </NativeDisclosure>
          )}
        </div>
      }
      benefitReview={offer.benefit?.kind === 'mapped' ? <BenefitDetails benefit={offer.benefit} review /> : null}
      supportingDetails={
        longTitles &&
        clipped && (
          <div className="space-y-4 text-sm leading-relaxed wrap-anywhere">
            <p className="break-words">{offer.subject.subject.title}</p>
            {separateTitle && (
              <p className="break-words">
                <span className="font-medium">{m.subject_choice_title_label()}: </span>
                {offer.title}
              </p>
            )}
          </div>
        )
      }
    />
  );
}
