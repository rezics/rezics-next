import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { ResourceDetails } from '../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { hostedOwnerBookHref } from './hosted-inventory';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { HostedReleaseSelectionView } from './hosted-release-selection-view';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { GamebookReleaseError } from './gamebook-release-view';
import { PreparedGamebookField } from './hosted-release-gamebook';
import { releaseCopy } from './hosted-release-preparation-copy';
import type { HostedReleasePreparationVisit } from './hosted-release-preparation';
import { HostedReleaseActivationEntry, type HostedReleaseActivationBinding } from './hosted-release-activation-entry';
import { activationCopy } from './hosted-release-activation-copy';

const control = 'ui-control text-start';

export function HostedReleasePreparationView({
  visit,
  locale,
  activation,
  resumeStageId,
}: {
  visit: HostedReleasePreparationVisit;
  resumeStageId?: string | null;
  locale: Locale;
  activation?: HostedReleaseActivationBinding;
}) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const feedback = useRef<HTMLHeadingElement>(null);
  const copy = releaseCopy[locale];
  const selectionCopy = releaseSelectionCopy[locale];
  const phase = state.kind === 'active' ? state.phase : 'ended';
  const focus = usePageResultFocus(visit);
  const pause = useRef<HTMLButtonElement>(null);
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!visit.isCurrent() || state.kind !== 'active') return;
    if (state.phase === 'paused' && pause.current) {
      focus.settle(pause.current);
      if (state.running && pause.current.ownerDocument.activeElement === pause.current) focus.capture(pause.current);
    } else if (!state.busy && !state.running) {
      focus.settle(state.phase === 'selecting' ? selectionHeading.current : feedback.current);
    }
  });
  if (state.kind === 'ended') return <p role="alert">{state.reason === 'denied' ? copy.denied : copy.ended}</p>;
  const { progress, review, owner } = state;
  const entryId = progress?.stage.gamebookEntryId;
  const draftEntryId = entryId ?? state.gamebook?.entryId;
  const entryTitle = state.gamebook?.entryId === entryId ? state.gamebook?.title : undefined;
  const gamebook = entryId ? (
    <p className="wrap-anywhere">
      {gamebookReleaseCopy[locale].entry} ·{' '}
      <strong>
        {entryTitle ? (
          <bdi>{entryTitle}</bdi>
        ) : (
          <ResourceIdentifier value={entryId} locale={locale} label={gamebookReleaseCopy[locale].entry} />
        )}
      </strong>
    </p>
  ) : null;
  const startDisabled = state.busy || (!!state.gamebook && !state.gamebook.entryId);
  if (activation && state.phase === 'prepared' && progress)
    return (
      <div className="studio-workspace mx-auto w-full max-w-4xl space-y-8 px-4 py-8">
        <header className="studio-header space-y-3">
          <h1 ref={feedback} tabIndex={-1}>
            {activationCopy[locale].heading}
          </h1>
          <a className="studio-skip inline-flex items-center" href={localizeHref('/studio?books=1', { locale })}>
            {m.studio_root_append_return({}, { locale })}
          </a>
        </header>
        {gamebook ?? <p>{gamebookReleaseCopy[locale].ordinary}</p>}
        <HostedReleaseActivationEntry {...activation} owner={owner} prepared={progress} locale={locale} />
      </div>
    );
  const failure = ['unknown', 'invalid', 'stale', 'unavailable', 'expired', 'cancelled', 'failed'].includes(phase);
  const message = {
    review: copy.review,
    paused: copy.paused,
    selecting: selectionCopy.heading,
    invalid: selectionCopy.invalid,
    unknown: copy.unknown,
    ready: copy.ready,
    prepared: copy.prepared,
    stale: copy.stale,
    unavailable: copy.unavailable,
    expired: copy.expired,
    cancelled: copy.cancelled,
    failed:
      progress?.stage.failure === 'missing_ancestor'
        ? selectionCopy.missing
        : progress?.stage.failure === 'stale_source'
          ? selectionCopy.stale
          : state.mode === 'selection'
            ? selectionCopy.incomplete
            : copy.failed,
  }[state.phase];
  const stage = progress?.stage;
  const version =
    review ??
    (state.phase === 'review'
      ? {
          catalogueId: owner.item.catalogueId,
          expectedRevisionId: owner.item.headRevisionId,
          expectedPublicationId: owner.item.publicationId,
        }
      : stage?.sourceRevisionId &&
          stage.sourceRevisionId === stage.expectedHeadRevisionId &&
          stage.expectedPublicationId !== undefined
        ? {
            catalogueId: stage.locator.catalogueId,
            expectedRevisionId: stage.sourceRevisionId,
            expectedPublicationId: stage.expectedPublicationId,
          }
        : null);
  const releaseLabel = state.phase === 'review' ? copy.publication : activationCopy[locale].previous;
  const peers = version
    ? [version.expectedRevisionId, ...(version.expectedPublicationId ? [version.expectedPublicationId] : [])]
    : [];
  const reviewing = state.phase === 'review';
  const problem = state.error?.gamebook;
  const refresh =
    failure && state.phase !== 'unknown' && !state.running ? (
      <Button
        className={control}
        variant={problem ? 'default' : 'outline'}
        disabled={state.busy}
        onClick={(event) => {
          focus.capture(event.currentTarget);
          void visit.refreshReview();
        }}
      >
        {copy.refresh}
      </Button>
    ) : null;
  const counts =
    progress && progress.stage.state !== 'collecting'
      ? [
          ...(!progress.candidate?.coverageComplete ? [[copy.selected, progress.stage.candidateCount]] : []),
          ...(state.mode === 'selection' && !progress.candidate?.coverageComplete
            ? [[copy.settled, progress.stage.settledInputCount]]
            : []),
          ...(progress.candidate
            ? [
                [copy.candidate, progress.candidate.placementCount],
                [copy.chapters, progress.candidate.chapterCount],
                [copy.roots, progress.candidate.rootCount],
              ]
            : []),
        ]
      : [];
  return (
    <div className="studio-workspace mx-auto w-full max-w-4xl space-y-8 px-4 py-8 selection:bg-primary selection:text-primary-foreground">
      <header className="space-y-3 border-b pb-4">
        <div className="studio-section-heading">
          <h1>{copy.heading}</h1>
          <a className="studio-skip inline-flex items-center" href={localizeHref('/studio?books=1', { locale })}>
            {m.studio_root_append_return({}, { locale })}
          </a>
        </div>
        <p className="text-xl font-semibold">{review?.title ?? owner.item.title}</p>
        {reviewing ? <p className="studio-help max-w-prose text-pretty">{copy.private}</p> : null}
        {state.mode !== 'selection' || !progress ? (
          <p className="studio-help max-w-prose text-pretty">{selectionCopy.languageScope}</p>
        ) : null}
        {activation && resumeStageId && state.phase === 'review' && !state.stageId && !state.busy ? (
          <a
            className="studio-skip inline-flex items-center"
            href={localizeHref(`${hostedOwnerBookHref(owner.item, owner.viewer)}&prepare=1&stageId=${resumeStageId}`, {
              locale,
            })}
          >
            {copy.resume} · {copy.progress}
          </a>
        ) : null}
      </header>
      {version ? (
        <section className="space-y-3">
          {reviewing ? (
            <h2 ref={feedback} tabIndex={-1}>
              {message}
            </h2>
          ) : null}
          <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="studio-help">{copy.draft}</dt>
              <dd>
                <ResourceIdentifier
                  label={copy.draft}
                  value={version.expectedRevisionId}
                  peers={peers}
                  locale={locale}
                />
              </dd>
            </div>
            <div>
              <dt className="studio-help">{releaseLabel}</dt>
              <dd>
                {version.expectedPublicationId ? (
                  <ResourceIdentifier
                    label={releaseLabel}
                    value={version.expectedPublicationId}
                    peers={peers}
                    locale={locale}
                  />
                ) : (
                  copy.absent
                )}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
      {counts.length ? (
        <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
          {counts.map(([label, count]) => (
            <div key={label} className="min-w-0">
              <dt className="studio-help">{label}</dt>
              <dd className="break-all tabular-nums">{new Intl.NumberFormat(locale).format(BigInt(count!))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {reviewing && visit.canChooseEntry() ? (
        <PreparedGamebookField visit={visit} state={state} locale={locale} />
      ) : (
        gamebook
      )}
      <HostedReleaseSelectionView
        visit={visit}
        state={state}
        locale={locale}
        heading={selectionHeading}
        capture={focus.capture}
      />
      <section className="space-y-4" aria-busy={state.busy}>
        {reviewing || problem || state.phase === 'selecting' ? (
          state.busy ? (
            <p role="status">{copy.working}</p>
          ) : null
        ) : (
          <h2
            ref={feedback}
            tabIndex={-1}
            className="max-w-prose rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span role={failure ? 'alert' : 'status'}>{state.busy || state.running ? copy.working : message}</span>
          </h2>
        )}
        {problem ? (
          <GamebookReleaseError
            locale={locale}
            problem={problem}
            source={
              version
                ? {
                    catalogueId: owner.item.catalogueId,
                    revision: version.expectedRevisionId,
                    viewer: owner.viewer,
                    current: visit.isCurrent,
                    bookHref:
                      owner.item.threadId === null && owner.item.headRevisionId === version.expectedRevisionId
                        ? localizeHref(hostedOwnerBookHref(owner.item, owner.viewer), { locale })
                        : undefined,
                  }
                : undefined
            }
            title={(id) => (entryId === id ? entryTitle : undefined)}
          />
        ) : null}
        {state.error && !problem && !failure ? <p role="alert">{copy.unavailable}</p> : null}
        <div className="flex flex-wrap items-start gap-3">
          {problem ? refresh : null}
          {reviewing ? (
            <Button
              className={control}
              disabled={startDisabled}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.start();
              }}
            >
              {copy.start}
            </Button>
          ) : null}
          {reviewing && visit.canChooseEntry() ? (
            <Button
              className={control}
              variant="outline"
              disabled={startDisabled}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.start('selection');
              }}
            >
              {selectionCopy.start}
            </Button>
          ) : null}
          {state.phase === 'paused' && progress ? (
            <Button
              className={control}
              ref={pause}
              variant={state.running ? 'outline' : 'default'}
              disabled={!state.running && state.busy}
              focusableWhenDisabled
              onClick={(event) => {
                focus.capture(event.currentTarget);
                if (state.running) visit.pause();
                else void visit.resume();
              }}
            >
              {state.running ? copy.pause : copy.resume}
            </Button>
          ) : null}
          {state.phase === 'unknown' ? (
            <Button
              className={control}
              disabled={state.busy}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.retry();
              }}
            >
              {copy.retry}
            </Button>
          ) : null}
          {state.phase === 'ready' ? (
            <Button
              className={control}
              disabled={state.busy}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.seal();
              }}
            >
              {copy.seal}
            </Button>
          ) : null}
          {state.stageId && ['invalid', 'stale', 'unavailable'].includes(state.phase) && !state.running ? (
            <Button
              className={control}
              variant="outline"
              disabled={state.busy}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.readProgress();
              }}
            >
              {copy.progress}
            </Button>
          ) : null}
          {progress &&
          !['unknown', 'prepared', 'expired', 'cancelled', 'failed'].includes(state.phase) &&
          !state.running ? (
            <Button
              className={control}
              variant="outline"
              disabled={state.busy}
              onClick={(event) => {
                focus.capture(event.currentTarget);
                void visit.cancel();
              }}
            >
              {copy.cancel}
            </Button>
          ) : null}
          {!problem ? refresh : null}
        </div>
      </section>
      {version || state.stageId ? (
        <ResourceDetails
          label={m.catalogue_technical_details({}, { locale })}
          locale={locale}
          className="studio-technical"
        >
          <dl>
            {version ? (
              <>
                <IdentifierDetail label={copy.catalogue} value={version.catalogueId} locale={locale} />
                <IdentifierDetail label={copy.draft} value={version.expectedRevisionId} locale={locale} />
                {version.expectedPublicationId && (
                  <IdentifierDetail label={releaseLabel} value={version.expectedPublicationId} locale={locale} />
                )}
              </>
            ) : null}
            {draftEntryId ? (
              <IdentifierDetail label={gamebookReleaseCopy[locale].entry} value={draftEntryId} locale={locale} />
            ) : null}
            {state.stageId ? <IdentifierDetail label={copy.stage} value={state.stageId} locale={locale} /> : null}
            {state.mode === 'selection' && progress ? (
              <>
                <dt>{selectionCopy.inputVersion}</dt>
                <dd>{new Intl.NumberFormat(locale).format(BigInt(progress.stage.inputVersion))}</dd>
              </>
            ) : null}
          </dl>
        </ResourceDetails>
      ) : null}
    </div>
  );
}
