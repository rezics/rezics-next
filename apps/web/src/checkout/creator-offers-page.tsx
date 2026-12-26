import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { startTrail, advanceTrail, type PageTrail } from '../search/visited-pages';
import { useRouter } from '@tanstack/react-router';
import { FullOfferTitle } from './full-offer-title';
import { distinctOfferTitle, offerScope } from './offer-identity';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import {
  CreatorOfferDraftNavigation,
  CreatorOfferDraftState,
  useCreatorOfferDraftNavigation,
} from './creator-offer-draft-navigation';
import { creatorPreviewGuard, useCreatorCurrentOrigin, useCreatorIntent } from './creator-current-origin';
import { Badge } from '@rezics/ui/shadcn/badge';
import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import {
  manageCreatorOffer,
  type CreatorOffer,
  type CreatorOfferGuard,
  type CreatorOfferMutation,
  type CreatorOfferResult,
  type CreatorOffersData,
  type CreatorOffersPageData,
} from './creator-offers';
import { CreatorPriceField, creatorNotice, parsedPrice } from './creator-offer-editor';
import { recordedMoneyUnit, recordedTaxBehavior } from './money-schema';
import { formatMinorAmount } from './money';
import { useCreatorOfferReading } from './creator-offer-reading';
import { CreatorOfferInspection, CreatorOfferInspectionTrigger } from './creator-offer-inspection';
import { RetainedOfferObservation } from './creator-offer-review/changed-offer';
import { CreatorOfferWorkspace, CreatorOfferWorkspacePanel } from './creator-offer-workspace';

// Only this page's edited rows are retained; untouched rows follow the current read.
const OfferJourney = createContext<{
  retain(offer: CreatorOffer): void;
  release(id: string): void;
  confirmOffer: (() => Promise<CreatorOffersPageData | null>) | undefined;
  reference?(offer: CreatorOffer): string | undefined;
  registerManagement(id: string, focus: () => void): () => void;
}>({ retain() {}, release() {}, confirmOffer: undefined, registerManagement: () => () => {} });

function OwnedOfferControls({
  offer,
  data,
  locale,
  guard,
}: {
  offer: CreatorOffer;
  data: CreatorOffersPageData;
  locale: string;
  guard?: CreatorOfferGuard | undefined;
}) {
  if (guard) return <OfferCommands offer={offer} data={data} locale={locale} guard={guard} />;
  return <StandaloneOfferCommands offer={offer} data={data} locale={locale} />;
}

function StandaloneOfferCommands({
  offer,
  data,
  locale,
}: {
  offer: CreatorOffer;
  data: CreatorOffersPageData;
  locale: string;
}) {
  const client = useContext(QueryClientContext);
  return client ? (
    <ObservedOfferCommands offer={offer} data={data} locale={locale} />
  ) : (
    <OfferCommands offer={offer} data={data} locale={locale} guard={creatorPreviewGuard} />
  );
}

function ObservedOfferCommands({
  offer,
  data,
  locale,
}: {
  offer: CreatorOffer;
  data: CreatorOffersPageData;
  locale: string;
}) {
  const current = useCreatorCurrentOrigin(
    'offer.list',
    JSON.stringify([locale, offer.id]),
    offer.contentEdition?.creatorAccountId ?? offer.contentPost?.creatorAccountId,
  );
  return <OfferCommands key={current.origin.id} offer={offer} data={data} locale={locale} guard={current.origin} />;
}

type ChangeIntent = {
  observed: CreatorOffer;
  text: string;
  pending: CreatorOfferMutation | null;
  csrfToken?: string | undefined;
  keys: CreatorOffersPageData['keys'][string] | undefined;
  rule: NonNullable<CreatorOffersPageData['schema']>['configuredSaleCurrencies'][number] | undefined;
  result: CreatorOfferResult | null;
};

function OfferCommands({
  offer,
  data,
  locale,
  guard,
}: {
  offer: CreatorOffer;
  data: CreatorOffersPageData;
  locale: string;
  guard: CreatorOfferGuard;
}) {
  const memory = useCreatorIntent<ChangeIntent>(guard, offer.id);
  const sender = useCreatorIntent<(data: CreatorOfferMutation) => Promise<CreatorOfferResult>>(
    guard,
    `${offer.id}-sender`,
  );
  const [resume] = useState(memory.value);
  const { retain, release, confirmOffer, registerManagement, reference } = useContext(OfferJourney);
  // Keep the observed row and original command stable while a write's outcome is uncertain.
  const [draft, setDraft] = useState(resume);
  const observed = draft?.observed ?? offer;
  const [text, setText] = useState(resume?.text ?? '');
  const [result, setResult] = useState<CreatorOfferResult | null>(resume?.result ?? null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [checking, setChecking] = useState(false);
  const reading = useRef(false);
  const [open, setOpen] = useState(false);
  const controlsId = useId();
  const managementTrigger = useRef<HTMLButtonElement>(null);
  const pending = useRef<CreatorOfferMutation | null>(resume?.pending ?? null);
  const submittedCsrf = useRef(resume?.csrfToken);
  const locked = useRef(resume?.result?.kind === 'saved');
  const keys = useRef(resume ? resume.keys : data.keys[observed.id]);
  if (!draft) keys.current = data.keys[offer.id];
  const rule = draft
    ? draft.rule
    : data.schema?.configuredSaleCurrencies.find((row) => row.currency === observed.currency);
  const mounted = useRef({ active: false });
  useLayoutEffect(() => {
    const current = { active: true };
    mounted.current = current;
    return () => {
      current.active = false;
    };
  }, []);
  const isCurrent = () => mounted.current.active && guard.isCurrent();
  const csrf = () => guard.csrfToken();
  const uncertain = result?.kind === 'retry';
  const conflicted = result?.kind === 'conflict';
  const requiresReview = !!result && result.kind !== 'retry' && result.kind !== 'saved';
  const frozen = busy || checking || uncertain || conflicted || (result?.kind === 'saved' && !confirmed);
  const editable = observed.state === 'active' && data.selling && !!csrf() && !!keys.current && guard.isCurrent();
  // Disclosure never hides an edited intent or an operation's recovery/result. Authority
  // withdrawal still belongs to the current-origin boundary that mounts these controls.
  const keepOpen = !!draft || busy || !!pending.current || !!result;
  const expanded = open || keepOpen;
  useLayoutEffect(
    () =>
      registerManagement(observed.id, () => {
        if (!isCurrent() || !managementTrigger.current?.isConnected) return;
        setOpen(true);
        managementTrigger.current.focus();
      }),
    [registerManagement, observed.id, guard],
  );
  function keepDraft(next: ChangeIntent) {
    memory.value = next;
    setDraft(next);
    retain(observed);
  }
  async function refreshSaved(review = false) {
    if (!confirmOffer || reading.current || !isCurrent()) return;
    const lifetime = mounted.current;
    reading.current = true;
    setChecking(true);
    try {
      // This read starts after the command result. An older or missing row cannot
      // settle the display, and reading never resubmits the saved command.
      const latest = await confirmOffer();
      const current = latest?.page.kind === 'ready' ? latest.page.offers.find((row) => row.id === observed.id) : null;
      if (
        !lifetime.active ||
        !guard.isCurrent() ||
        !current ||
        (review && !latest?.schema) ||
        (review ? current.revision < observed.revision : current.revision <= observed.revision)
      )
        return;
      pending.current = null;
      submittedCsrf.current = undefined;
      keys.current = { reprice: crypto.randomUUID(), delist: crypto.randomUUID() };
      if (review) {
        // Only this explicit review can adopt newer terms; preserve the typed price.
        const next: ChangeIntent = {
          observed: current,
          text,
          pending: null,
          keys: keys.current,
          rule: latest!.schema!.configuredSaleCurrencies.find((row) => row.currency === current.currency),
          result: null,
        };
        memory.value = next;
        setDraft(next);
        retain(current);
        setResult(null);
        locked.current = false;
        return;
      }
      delete memory.value;
      setDraft(undefined);
      setText('');
      setConfirmed(true);
      locked.current = false;
      release(observed.id);
    } catch {
      // The write is confirmed even when the subsequent availability read fails.
    } finally {
      reading.current = false;
      if (lifetime.active && guard.isCurrent()) setChecking(false);
    }
  }
  async function change(operation: 'reprice' | 'delist') {
    const lifetime = mounted.current;
    const owns = () => lifetime.active && guard.isCurrent();
    const csrfToken = csrf();
    if (
      !isCurrent() ||
      reading.current ||
      !csrfToken ||
      locked.current ||
      (requiresReview && operation === 'reprice') ||
      !editable
    )
      return;
    if (!pending.current) {
      const key = keys.current?.[operation];
      if (!key) return;
      const amount = parsedPrice(text, rule);
      if (operation === 'reprice' && amount === null) return;
      submittedCsrf.current = csrfToken;
      pending.current =
        operation === 'delist'
          ? { operation, offerId: observed.id, expectedRevision: observed.revision, idempotencyKey: key }
          : {
              operation,
              offerId: observed.id,
              expectedRevision: observed.revision,
              idempotencyKey: key,
              unitAmountMinor: amount!,
            };
      const execute = manageCreatorOffer;
      sender.value = (data) => execute({ data, headers: { 'X-CSRF-Token': csrfToken } });
    }
    keepDraft({
      observed,
      text,
      pending: pending.current,
      csrfToken: submittedCsrf.current,
      keys: keys.current,
      rule,
      result: { kind: 'retry' },
    });
    locked.current = true;
    setConfirmed(false);
    setResult(null);
    setBusy(true);
    let saved = false;
    let conflictedResult = false;
    try {
      const next = await sender.value!(pending.current);
      if (!owns()) return;
      saved = next.kind === 'saved';
      conflictedResult = next.kind === 'conflict';
      setResult(next);
      if (next.kind !== 'retry' && next.kind !== 'saved' && next.kind !== 'conflict') {
        pending.current = null;
        keys.current = { reprice: crypto.randomUUID(), delist: crypto.randomUUID() };
      }
      memory.value = {
        observed,
        text,
        pending: pending.current,
        csrfToken: submittedCsrf.current,
        keys: keys.current,
        rule,
        result: next,
      };
      if (saved) void refreshSaved();
    } catch {
      if (owns()) setResult({ kind: 'retry' });
    } finally {
      if (owns()) {
        locked.current = saved || conflictedResult;
        setBusy(false);
      }
    }
  }
  if (observed.state !== 'active' && !result) return null;
  return (
    <>
      <Button
        ref={managementTrigger}
        type="button"
        variant="outline"
        aria-expanded={expanded}
        aria-controls={controlsId}
        aria-label={m.creator_offer_controls_manage_offer({
          title: [observed.title, reference?.(observed)].filter(Boolean).join(' · '),
        })}
        aria-disabled={keepOpen}
        aria-describedby={keepOpen ? `${controlsId}-retained` : undefined}
        className="ui-control text-center"
        onClick={() => {
          if (!keepOpen) setOpen((value) => !value);
        }}
      >
        {m.creator_offer_controls_manage()}
      </Button>
      <CreatorOfferDraftState
        guard={guard}
        dirty={result?.kind !== 'saved' && text !== ''}
        mayCommit={busy || uncertain}
        discard={() => {
          delete memory.value;
          setDraft(undefined);
          setText('');
          setResult(null);
          release(observed.id);
        }}
      />
      <div id={controlsId} hidden={!expanded} className="w-full min-w-0 space-y-4 [overflow-wrap:anywhere]">
        {keepOpen && (
          <p id={`${controlsId}-retained`} className="text-sm leading-relaxed text-muted-foreground">
            {m.creator_offer_controls_retained()}
          </p>
        )}
        {busy && <p role="status">{m.creator_saving()}</p>}
        {observed.state === 'active' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void change('reprice');
            }}
            className="space-y-4 border-s-2 border-border ps-4"
          >
            <CreatorPriceField
              rule={rule}
              text={text}
              onChange={(next) => {
                if (isCurrent() && !frozen) {
                  keepDraft({
                    observed,
                    text: next,
                    pending: pending.current,
                    keys: keys.current,
                    rule,
                    result: confirmed ? null : result,
                  });
                  if (confirmed) setResult(null);
                  setText(next);
                }
              }}
              locale={locale}
              policyUnavailable={data.schema === null}
              disabled={!editable || frozen}
            />
            <p className="text-sm leading-relaxed text-muted-foreground">{m.creator_revision_meaning()}</p>
            {!rule && data.schema !== null && (
              <p className="text-sm" role="status">
                {m.creator_price_unavailable()}
              </p>
            )}
            {uncertain ? (
              <Button
                className="ui-control"
                type="button"
                onClick={() => {
                  if (pending.current?.operation !== 'create') void change(pending.current?.operation ?? 'reprice');
                }}
                disabled={busy || !editable}
              >
                {m.creator_retry()}
              </Button>
            ) : (
              <div className="flex flex-wrap gap-3">
                <Button
                  className="ui-control"
                  type="submit"
                  disabled={!editable || frozen || requiresReview || parsedPrice(text, rule) === null}
                >
                  {m.creator_reprice()}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  variant="destructive"
                  disabled={!editable || frozen}
                  onClick={() => void change('delist')}
                >
                  {m.creator_delist()}
                </Button>
              </div>
            )}
          </form>
        )}
        {result && <p role={result.kind === 'saved' ? 'status' : 'alert'}>{creatorNotice(result.kind)}</p>}
        {(requiresReview || (result?.kind === 'saved' && !confirmed)) && confirmOffer && (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={checking}
            onClick={() => void refreshSaved(requiresReview)}
          >
            {checking
              ? m.creator_offers_preparing()
              : requiresReview
                ? m.offer_review_terms()
                : m.creator_offers_refresh()}
          </Button>
        )}
      </div>
    </>
  );
}

export function creatorOffersHref(locale: string, cursor?: string): string {
  return `/${locale}/creator/offers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
}

export type OfferPositions = {
  accepted?: { cursor: string | undefined; next: string | null; trail: PageTrail };
};

function OfferPages({
  cursor,
  next,
  trail,
  locale,
  footer = false,
}: {
  cursor: string | undefined;
  next: string | null;
  trail: PageTrail;
  locale: string;
  footer?: boolean;
}) {
  const navigate = useCreatorOfferDraftNavigation();
  const router = useRouter({ warn: false });
  return (
    <VisitedPageNavigation
      current={cursor}
      offered={next}
      section={m.creator_offers_pagination({}, { locale: locale as Locale })}
      trail={trail}
      locale={locale}
      footer={footer}
      href={(target) => creatorOffersHref(locale, target)}
      onMove={(event) => {
        if (
          !router ||
          !navigate ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        void navigate(event.currentTarget.getAttribute('href')!);
      }}
    />
  );
}

export function CreatorOffersPage({
  page: suppliedPage,
  positions,
  data,
  locale,
  cursor,
  offerPageAvailable = true,
  guard,
  onRefresh,
  onConfirm,
  refreshing = false,
}: {
  page?: CreatorOffersData;
  positions?: OfferPositions;
  data?: CreatorOffersPageData;
  locale: string;
  cursor?: string;
  offerPageAvailable?: boolean;
  guard?: CreatorOfferGuard | undefined;
  onRefresh?: () => void;
  onConfirm?: () => Promise<CreatorOffersPageData | null>;
  refreshing?: boolean;
}) {
  const messageOptions = { locale: locale as Locale };
  const revisionPrefix = useId();
  const memory = useCreatorIntent<Record<string, CreatorOffer>>(guard ?? creatorPreviewGuard, 'offer-rows');
  const [retained, setRetained] = useState(memory.value ?? {});
  function retain(offer: CreatorOffer) {
    if (!guard?.isCurrent()) return;
    const previous = memory.value ?? retained;
    if (previous[offer.id] === offer) return;
    const next = { ...previous, [offer.id]: offer };
    memory.value = next;
    setRetained(next);
  }
  function release(id: string) {
    if (!guard?.isCurrent()) return;
    const next = { ...(memory.value ?? retained) };
    delete next[id];
    memory.value = next;
    setRetained(next);
  }
  const page = data?.page ?? suppliedPage ?? { kind: 'unavailable' as const };
  const prior = positions?.accepted;
  const trail = !prior
    ? startTrail(cursor)
    : prior.cursor === cursor
      ? prior.trail
      : advanceTrail(prior.trail, prior.cursor, cursor, prior.next === cursor ? 'next' : 'previous');
  useLayoutEffect(() => {
    if (!positions || !guard?.isCurrent() || page.kind !== 'ready') return;
    positions.accepted = { cursor, next: page.next, trail };
    if (prior && prior.cursor !== cursor) document.getElementById('creator-offers-heading')?.focus();
  }, [positions, page, cursor, guard]);
  const reading = useCreatorOfferReading({ page, locale, cursor, guard });
  const offers =
    page.kind === 'ready'
      ? [
          ...page.offers.map((offer) => retained[offer.id] ?? offer),
          ...Object.values(retained).filter((offer) => !page.offers.some((current) => current.id === offer.id)),
        ]
      : [];
  const peers = identityPeers(
    offers,
    (offer) => offer.id,
    (offer) => [
      offer.title,
      offer.state,
      offer.revision,
      offerScope(offer),
      offer.contentEdition?.source.licence,
      recordedTaxBehavior(offer) === 'exclusive',
      formatMinorAmount(locale, offer.currency, offer.unitAmountMinor, recordedMoneyUnit(offer), 'summary-with-code'),
    ],
  );
  function reference(offer: CreatorOffer) {
    const matches = peers.get(offer.id);
    return matches && shortenIdentifier(offer.id, matches);
  }
  const activeOffers = offers.filter((offer) => offer.state === 'active');
  const href = creatorOffersHref(locale, cursor);
  const notice =
    page.kind === 'denied'
      ? m.creator_offers_denied()
      : page.kind === 'stale'
        ? m.creator_offers_stale()
        : page.kind === 'error'
          ? m.creator_offers_error()
          : page.kind === 'preparing'
            ? m.creator_offers_preparing()
            : page.kind === 'closed' || page.kind === 'rejected'
              ? creatorNotice(page.kind)
              : m.creator_offers_unavailable();
  const restart = page.kind === 'stale' || page.kind === 'error';
  return (
    <CreatorOfferDraftNavigation>
      <CreatorOfferWorkspace>
        <section className="min-w-0 space-y-5 text-foreground" aria-labelledby="creator-offers-heading">
          {page.kind === 'ready' && <CreatorCommerceNavigation section="offers" locale={locale} sectionHref={href} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PageHeading id="creator-offers-heading" tabIndex={-1}>
              {m.creator_offers_heading()}
            </PageHeading>
            <div className="flex min-w-0 flex-wrap gap-2">
              {page.kind === 'ready' && data?.selling && (
                <a href={`/${locale}/creator/offers/new`} className={buttonVariants({ className: 'ui-control' })}>
                  {m.creator_new_offer()}
                </a>
              )}
              {page.kind === 'ready' &&
                (onRefresh ? (
                  <Button className="ui-control" variant="outline" onClick={onRefresh} disabled={refreshing}>
                    {m.creator_offers_refresh()}
                  </Button>
                ) : (
                  <a href={href} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
                    {m.creator_offers_refresh()}
                  </a>
                ))}
            </div>
          </div>
          {page.kind === 'ready' && offers.length > 0 && (
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.creator_offers_intro()}</p>
          )}
          {page.kind !== 'ready' ? (
            <CreatorOfferWorkspacePanel role={page.kind === 'preparing' ? 'status' : 'alert'} className="space-y-3">
              <p>{notice}</p>
              {page.kind !== 'preparing' && (
                <a
                  href={restart ? creatorOffersHref(locale) : href}
                  className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                >
                  {restart ? m.creator_offers_restart({}, messageOptions) : m.creator_offers_retry({}, messageOptions)}
                </a>
              )}
            </CreatorOfferWorkspacePanel>
          ) : (
            <>
              <OfferPages cursor={cursor} next={page.next} trail={trail} locale={locale} />
              <div
                className={
                  reading.observed
                    ? 'grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
                    : 'min-w-0'
                }
              >
                <div className="min-w-0">
                  {offers.length === 0 ? (
                    <CreatorOfferWorkspacePanel role="status" className="space-y-2">
                      <p className="font-medium">
                        {cursor || page.next ? m.creator_offers_page_empty() : m.creator_offers_empty()}
                      </p>
                    </CreatorOfferWorkspacePanel>
                  ) : (
                    <OfferJourney.Provider
                      value={{
                        retain,
                        release,
                        confirmOffer: onConfirm,
                        registerManagement: reading.registerManagement,
                        reference,
                      }}
                    >
                      <CreatorOfferWorkspacePanel className="space-y-3">
                        <ul className="min-w-0 divide-y divide-border border-y">
                          {offers.map((offer) => (
                            <ContentItem
                              key={offer.id}
                              data-offer-state={offer.state}
                              title={offer.title}
                              {...(activeOffers.some((other) => other.id !== offer.id && other.title === offer.title)
                                ? {
                                    primaryLinkLabel: [distinctOfferTitle(offer, activeOffers), reference(offer)]
                                      .filter(Boolean)
                                      .join(' · '),
                                  }
                                : {})}
                              headingLevel={2}
                              {...(offer.state === 'active' &&
                              offerPageAvailable &&
                              page.offers.some((current) => current.id === offer.id && current.state === 'active')
                                ? { href: `/${locale}/offers/${offer.id}` }
                                : {})}
                              forceOverlay={reading.selected(offer)}
                              className={`py-5 [&_h2]:wrap-anywhere [&_[data-content-item-slot=actions]]:basis-full [&_[data-content-item-slot=trailing]]:basis-full ${offer.title.length > 40 ? '[&_h2]:line-clamp-3' : ''}`}
                              context={
                                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <Badge
                                    variant={offer.state === 'active' ? 'secondary' : 'outline'}
                                    className="h-auto whitespace-normal"
                                  >
                                    {offer.state === 'active' ? m.creator_offers_active() : m.creator_offers_delisted()}
                                  </Badge>
                                  <span id={`${revisionPrefix}-${offer.id}`}>
                                    {m.offer_terms_revision({ revision: String(offer.revision) })}
                                  </span>
                                  {peers.has(offer.id) && (
                                    <ResourceIdentifier
                                      value={offer.id}
                                      peers={peers.get(offer.id)}
                                      label={m.creator_offers_offer_id()}
                                    />
                                  )}
                                </span>
                              }
                              metadata={
                                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                                  <p className="text-base font-semibold text-foreground tabular-nums">
                                    {formatMinorAmount(
                                      locale,
                                      offer.currency,
                                      offer.unitAmountMinor,
                                      recordedMoneyUnit(offer),
                                      'summary-with-code',
                                    ) ?? m.creator_offers_amount_unavailable()}
                                  </p>
                                  <p>
                                    {recordedTaxBehavior(offer) === 'exclusive'
                                      ? m.commerce_before_tax()
                                      : m.commerce_tax_unknown()}
                                  </p>
                                  {offer.contentPost ? (
                                    <p>{offerScope(offer)}</p>
                                  ) : offer.contentEdition === null ? (
                                    <p className="basis-full leading-relaxed">{m.creator_offers_unknown()}</p>
                                  ) : (
                                    <p>
                                      {offerScope(offer)} · {offer.contentEdition.source.licence}
                                    </p>
                                  )}
                                </div>
                              }
                              actions={
                                <div
                                  role="group"
                                  aria-label={distinctOfferTitle(offer, activeOffers)}
                                  aria-describedby={`${revisionPrefix}-${offer.id}`}
                                  className="flex w-full min-w-0 flex-wrap gap-2 @min-[40rem]/content-item:justify-end [&>button]:min-w-0 [&>button]:grow @min-[40rem]/content-item:[&>button]:grow-0 [&>section]:basis-full"
                                >
                                  <CreatorOfferInspectionTrigger offer={offer} reading={reading} />
                                  {retained[offer.id] && (
                                    <RetainedOfferObservation
                                      observed={offer}
                                      received={page.offers.find((current) => current.id === offer.id)}
                                      locale={locale}
                                    />
                                  )}
                                  {data && (
                                    <OwnedOfferControls offer={offer} data={data} locale={locale} guard={guard} />
                                  )}
                                </div>
                              }
                              trailing={offer.title.length > 40 && <FullOfferTitle title={offer.title} />}
                            />
                          ))}
                        </ul>
                      </CreatorOfferWorkspacePanel>
                    </OfferJourney.Provider>
                  )}
                </div>
                <CreatorOfferInspection
                  reading={reading}
                  locale={locale}
                  restartHref={creatorOffersHref(locale)}
                  retained={reading.observed ? retained[reading.observed.id] : undefined}
                  managementAvailable={!!data}
                  offerPageAvailable={offerPageAvailable}
                />
              </div>
              {offers.length >= 5 && (
                <OfferPages cursor={cursor} next={page.next} trail={trail} locale={locale} footer />
              )}
            </>
          )}
        </section>
      </CreatorOfferWorkspace>
    </CreatorOfferDraftNavigation>
  );
}
