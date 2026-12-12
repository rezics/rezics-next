import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { CreatorOfferDraftNavigation, CreatorOfferDraftState } from './creator-offer-draft-navigation';
import { creatorPreviewGuard, useCreatorCurrentOrigin, useCreatorIntent } from './creator-current-origin';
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
import { CreatorOfferRowOverview } from './creator-offer-review/row-overview';
import {
  CreatorOfferWorkspace,
  CreatorOfferWorkspaceDisclosure,
  CreatorOfferWorkspacePanel,
} from './creator-offer-workspace';

// Only this page's edited rows are retained; untouched rows follow the current read.
const OfferJourney = createContext<{
  retain(offer: CreatorOffer): void;
  release(id: string): void;
  confirmOffer: (() => Promise<CreatorOffersPageData | null>) | undefined;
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
    offer.contentEdition?.creatorAccountId,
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
  const { retain, release, confirmOffer, registerManagement } = useContext(OfferJourney);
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
        aria-label={m.creator_offer_controls_manage_offer({ title: observed.title })}
        aria-disabled={keepOpen}
        aria-describedby={keepOpen ? `${controlsId}-retained` : undefined}
        className="h-auto min-h-10 max-w-full whitespace-normal text-start"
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
            {!rule && (
              <p className="text-sm" role="status">
                {m.creator_price_unavailable()}
              </p>
            )}
            {uncertain ? (
              <Button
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
                  type="submit"
                  disabled={!editable || frozen || requiresReview || parsedPrice(text, rule) === null}
                >
                  {m.creator_reprice()}
                </Button>
                <Button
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
          <Button type="button" variant="outline" disabled={checking} onClick={() => void refreshSaved(requiresReview)}>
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

export function CreatorOffersPage({
  page: suppliedPage,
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
  const reading = useCreatorOfferReading({ page, locale, cursor, guard });
  const offers =
    page.kind === 'ready'
      ? [
          ...page.offers.map((offer) => retained[offer.id] ?? offer),
          ...Object.values(retained).filter((offer) => !page.offers.some((current) => current.id === offer.id)),
        ]
      : [];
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
            <PageHeading id="creator-offers-heading">{m.creator_offers_heading()}</PageHeading>
            <div className="flex min-w-0 flex-wrap gap-2">
              {page.kind === 'ready' && data?.selling && (
                <a href={`/${locale}/creator/offers/new`} className={buttonVariants()}>
                  {m.creator_new_offer()}
                </a>
              )}
              {page.kind === 'ready' &&
                (onRefresh ? (
                  <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
                    {m.creator_offers_refresh()}
                  </Button>
                ) : (
                  <a href={href} className={buttonVariants({ variant: 'outline' })}>
                    {m.creator_offers_refresh()}
                  </a>
                ))}
            </div>
          </div>
          {page.kind === 'ready' && (
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.creator_offers_intro()}</p>
          )}
          {page.kind !== 'ready' ? (
            <CreatorOfferWorkspacePanel role={page.kind === 'preparing' ? 'status' : 'alert'} className="space-y-3">
              <p>{notice}</p>
              {page.kind !== 'preparing' && (
                <a href={restart ? creatorOffersHref(locale) : href} className={buttonVariants({ variant: 'outline' })}>
                  {restart ? m.creator_offers_restart({}, messageOptions) : m.creator_offers_retry({}, messageOptions)}
                </a>
              )}
            </CreatorOfferWorkspacePanel>
          ) : (
            <>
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
                      <p className="text-sm text-muted-foreground">{m.creator_offers_empty_hint()}</p>
                    </CreatorOfferWorkspacePanel>
                  ) : (
                    <OfferJourney.Provider
                      value={{
                        retain,
                        release,
                        confirmOffer: onConfirm,
                        registerManagement: reading.registerManagement,
                      }}
                    >
                      <CreatorOfferWorkspacePanel className="space-y-3">
                        <ul className="min-w-0 divide-y divide-border border-y">
                          {offers.map((offer) => (
                            <ContentItem
                              key={offer.id}
                              data-offer-state={offer.state}
                              title={offer.title}
                              headingLevel={2}
                              {...(offer.state === 'active' &&
                              offerPageAvailable &&
                              page.offers.some((current) => current.id === offer.id && current.state === 'active')
                                ? { href: `/${locale}/offers/${offer.id}` }
                                : {})}
                              forceOverlay={reading.selected(offer)}
                              className="py-5 [&_h2]:line-clamp-3 [&_h2]:wrap-anywhere [&_[data-content-item-slot=actions]]:basis-full [&_[data-content-item-slot=trailing]]:basis-full"
                              context={
                                <span id={`${revisionPrefix}-${offer.id}`}>
                                  {m.creator_inspect_row_basis({ revision: offer.revision })}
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
                                    ) ?? m.creator_offers_amount_unavailable()}{' '}
                                  </p>
                                  <p>
                                    {recordedTaxBehavior(offer) === 'exclusive'
                                      ? m.commerce_before_tax()
                                      : m.commerce_tax_unknown()}
                                  </p>
                                  <p className="basis-full leading-relaxed">
                                    {offer.contentEdition === null
                                      ? m.creator_offers_unknown()
                                      : m.creator_offers_captured()}
                                  </p>
                                </div>
                              }
                              state={
                                <p className="text-sm font-medium">
                                  {offer.state === 'active' ? m.creator_offers_active() : m.creator_offers_delisted()}
                                </p>
                              }
                              preview={<CreatorOfferRowOverview offer={offer} />}
                              actions={
                                <div
                                  role="group"
                                  aria-label={offer.title}
                                  aria-describedby={`${revisionPrefix}-${offer.id}`}
                                  className="flex w-full min-w-0 flex-wrap items-stretch gap-2 [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:flex-[1_1_9rem] sm:[&>button]:min-h-10 [&>section]:basis-full"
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
                              trailing={
                                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 [&_details[open]]:basis-full">
                                  <CreatorOfferWorkspaceDisclosure title={m.commerce_full_title()}>
                                    <p className="break-words text-sm [overflow-wrap:anywhere]">{offer.title}</p>
                                  </CreatorOfferWorkspaceDisclosure>
                                  <CreatorOfferWorkspaceDisclosure title={m.creator_offers_technical_details()}>
                                    <dl className="space-y-2 py-2 text-sm">
                                      <div>
                                        <dt className="font-medium">{m.creator_offers_offer_id()}</dt>
                                        <dd className="break-all">
                                          <code>{offer.id}</code>
                                        </dd>
                                      </div>
                                      <div>
                                        <dt className="font-medium">{m.creator_offers_offer_revision()}</dt>
                                        <dd>
                                          <code>{offer.revision}</code>
                                        </dd>
                                      </div>
                                      {offer.contentEdition !== null && (
                                        <div>
                                          <dt className="font-medium">{m.creator_offers_edition_locator()}</dt>
                                          <dd className="break-all">
                                            <code>{`${offer.contentEdition.benefit.resource.route}/${offer.contentEdition.benefit.resource.id}`}</code>
                                          </dd>
                                        </div>
                                      )}
                                    </dl>
                                  </CreatorOfferWorkspaceDisclosure>
                                </div>
                              }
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
              {(cursor || page.next) && (
                <nav aria-label={m.creator_offers_pagination({}, messageOptions)} className="flex flex-wrap gap-3">
                  {cursor && (
                    <a href={creatorOffersHref(locale)} className={buttonVariants({ variant: 'outline' })}>
                      {m.creator_offers_restart({}, messageOptions)}
                    </a>
                  )}
                  {page.next && (
                    <a href={creatorOffersHref(locale, page.next)} className={buttonVariants({ variant: 'outline' })}>
                      {m.creator_offers_next({}, messageOptions)}
                    </a>
                  )}
                </nav>
              )}
            </>
          )}
        </section>
      </CreatorOfferWorkspace>
    </CreatorOfferDraftNavigation>
  );
}
