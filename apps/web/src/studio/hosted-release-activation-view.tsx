import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { ResourceDetails } from '../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { manuscriptCopy } from './manuscript-editor-copy';
import { activationCopy } from './hosted-release-activation-copy';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { releaseCopy } from './hosted-release-preparation-copy';
import { HostedReleaseReaderLink } from './hosted-release-reader-link-action';
import { HostedReleaseComparisonView } from './hosted-release-comparison-view';
import type { HostedReleaseActivationVisit } from './hosted-release-activation';

const control = 'ui-control text-start';

/** Composes inside preparation's existing workspace; no nested page, modal or additional private locator. */
export function HostedReleaseActivationView({
  visit,
  locale,
}: {
  visit: HostedReleaseActivationVisit;
  locale: Locale;
}) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const copy = activationCopy[locale];
  const preparation = releaseCopy[locale];
  const feedback = useRef<HTMLParagraphElement>(null);
  const phase = state.kind === 'active' ? state.phase : 'ended';
  useEffect(() => {
    if (state.kind === 'active' && !state.busy && visit.isCurrent()) feedback.current?.focus();
  }, [visit, phase, state.kind === 'active' && state.paused, state.kind === 'active' && state.readback]);
  if (state.kind === 'ended')
    return <p role="alert">{state.reason === 'denied' ? preparation.denied : preparation.ended}</p>;
  const { review, progress, receipt } = state;
  const openingBookHref = visit.openingBookHref;
  const reason = state.error?.reason;
  let blocked = copy.blocked;
  if (reason === 'chapter_not_eligible')
    blocked = openingBookHref ? m.studio_point_manuscript_unavailable({}, { locale }) : copy.chapter_not_eligible;
  if (reason === 'catalogue_not_public') {
    if (!review.manuscriptOpening) blocked = copy.catalogue_not_public;
    else if (openingBookHref) blocked = copy.privateOpening;
  }
  const status = {
    review: copy.review,
    checking: state.paused ? copy.paused : copy.checking,
    ready: copy.ready,
    restart: copy.restart,
    unknown: copy.unknown,
    blocked,
    activated: copy.activated,
  }[state.phase];
  const readback = {
    idle: null,
    reading: receipt ? copy.reading : m.studio_draft_point_loading({}, { locale }),
    observed: copy.observed,
    unavailable: receipt ? copy.unavailable : m.studio_draft_point_refresh_failed({}, { locale }),
    different: copy.different,
    'not-public': copy.notPublic,
    empty: copy.empty,
    verified: copy.verified,
  }[state.readback];
  const rows: [string, string | null][] = [
    [preparation.draft, review.sourceRevisionId],
    [copy.previous, review.expectedPublicationId],
  ];
  const references: [string, string][] = [
    [preparation.stage, review.stageId],
    [preparation.catalogue, review.catalogueId],
    [copy.candidateId, review.candidateId],
    [copy.generation, review.candidateGenerationId],
  ];
  if (progress) references.push([copy.pass, progress.passId]);
  if (receipt) rows.push([copy.receipt, receipt.publicationId!]);
  if (state.observedPublicationId !== undefined) rows.push([copy.observation, state.observedPublicationId]);
  const peers = rows.flatMap(([, value]) => (value ? [value] : []));
  const counts: [string, string][] = [
    [preparation.candidate, review.placementCount],
    [preparation.chapters, review.chapterCount],
    ...(progress
      ? ([
          [copy.checked, progress.checkedTargetCount],
          [copy.total, progress.totalTargetCount],
        ] as [string, string][])
      : []),
  ];
  return (
    <section
      className="min-w-0 space-y-6 selection:bg-primary selection:text-primary-foreground"
      aria-label={copy.heading}
    >
      <header className="space-y-3">
        <h2 className="max-w-prose break-words text-balance text-2xl font-semibold">{review.title}</h2>
        {state.comparison ? <p className="max-w-prose">{releaseSelectionCopy[locale].languageScope}</p> : null}
      </header>
      <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-sm">
        {rows
          .filter(([label, value]) => label !== copy.observation || value !== receipt?.publicationId)
          .map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="studio-help">{label}</dt>
              <dd>
                {value ? (
                  <ResourceIdentifier value={value} label={label} peers={peers} locale={locale} />
                ) : (
                  preparation.absent
                )}
              </dd>
            </div>
          ))}
      </dl>
      <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
        {counts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="studio-help">{label}</dt>
            <dd className="break-all tabular-nums">{new Intl.NumberFormat(locale).format(BigInt(value))}</dd>
          </div>
        ))}
      </dl>
      <ResourceDetails
        label={m.catalogue_technical_details({}, { locale })}
        locale={locale}
        className="studio-technical"
      >
        <dl>
          {[...rows, ...references].map(([label, value]) =>
            value ? <IdentifierDetail key={label} label={label} value={value} locale={locale} /> : null,
          )}
        </dl>
      </ResourceDetails>
      {state.comparison ? (
        <HostedReleaseComparisonView visit={visit} comparison={state.comparison} locale={locale} />
      ) : null}
      <div className="space-y-4" aria-busy={state.busy}>
        {openingBookHref ? <h3>{manuscriptCopy[locale].visibility}</h3> : null}
        <p
          ref={feedback}
          tabIndex={-1}
          role={['unknown', 'blocked', 'restart'].includes(state.phase) ? 'alert' : 'status'}
          className="max-w-prose rounded-sm text-pretty outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {state.busy && !state.continuous && state.readback !== 'reading' ? preparation.working : status}
        </p>
        {readback ? (
          <p
            role={['unavailable', 'different', 'not-public'].includes(state.readback) ? 'alert' : 'status'}
            className="max-w-prose text-pretty"
          >
            {readback}
          </p>
        ) : null}
        <div className="flex flex-wrap items-start gap-3">
          {openingBookHref ? (
            <a
              className="ui-control inline-flex items-center underline underline-offset-4"
              href={localizeHref(openingBookHref, { locale })}
              target="_blank"
              rel="noopener noreferrer"
            >
              {manuscriptCopy[locale].openBook} · {m.books_catalogue_new_tab({}, { locale })}
            </a>
          ) : null}
          {state.phase === 'review' || openingBookHref ? (
            <Button className={control} disabled={state.busy} onClick={() => void visit.start()}>
              {copy.start}
            </Button>
          ) : null}
          {state.phase === 'checking' && !state.paused ? (
            <>
              <Button
                className={control}
                disabled={!state.continuous && state.busy}
                onClick={() => (state.continuous ? visit.pause() : void visit.checkRemaining())}
              >
                {state.continuous ? copy.pause : copy.remaining}
              </Button>
              {!state.continuous && (
                <Button
                  className={control}
                  variant="outline"
                  disabled={state.busy}
                  onClick={() => void visit.checkNext()}
                >
                  {copy.next}
                </Button>
              )}
            </>
          ) : null}
          {state.phase === 'checking' && state.paused ? (
            <Button className={control} disabled={state.busy} onClick={() => void visit.resume()}>
              {copy.resume}
            </Button>
          ) : null}
          {state.phase === 'ready' ? (
            <Button className={control} disabled={state.busy} onClick={() => void visit.activate()}>
              {copy.activate}
            </Button>
          ) : null}
          {state.phase === 'restart' ? (
            <Button className={control} disabled={state.busy} onClick={() => void visit.restartAuthority()}>
              {copy.restartAction}
            </Button>
          ) : null}
          {state.phase === 'unknown' ? (
            <Button className={control} disabled={state.busy} onClick={() => void visit.retry()}>
              {copy.retry}
            </Button>
          ) : null}
          {['unknown', 'activated'].includes(state.phase) ? (
            <Button
              className={control}
              variant="outline"
              disabled={state.busy}
              onClick={() => void visit.readPublication()}
            >
              {receipt ? copy.read : m.studio_draft_point_refresh({}, { locale })}
            </Button>
          ) : null}
        </div>
        <HostedReleaseReaderLink binding={visit.readerLink} locale={locale} />
      </div>
    </section>
  );
}
