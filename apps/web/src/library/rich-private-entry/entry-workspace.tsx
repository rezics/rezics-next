import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { PersonalEntry, PersonalEntryObservation, PersonalEntrySourceCorrection } from '@rezics/client';
import { m } from '../../paraglide/messages.js';
import type { AnnotationDraft, AnnotationConfirmation, AnnotationField, AnnotationIssues } from './contract';
import { AnnotationEditor, type AnnotationEditorRefs } from './annotation-editor';
import { AnnotationNote, AnnotationPriority, AnnotationReview, AnnotationSaved } from './annotation-review';
import { AnnotationDeparture, type AnnotationDepartureIntent } from './annotation-departure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { SourceCorrectionDraft } from './source-correction';
import { SourceCorrectionEditor, type SourceCorrectionNotice } from './source-correction-editor';

function privacyText(value: PersonalEntryObservation['privacy']) {
  if (value.status === 'absent') return m.library_rich_source_not_supplied();
  if (value.status === 'cleared') return m.library_rich_source_cleared();
  if (value.status === 'unknown')
    return value.sourceValue
      ? m.library_rich_source_unknown_value({ value: value.sourceValue })
      : m.library_rich_source_unknown();
  return value.meaning === 'private' ? m.library_rich_source_private() : m.library_rich_source_visible();
}

function timestampText(value: PersonalEntryObservation['sourceCreated']) {
  if (value.status === 'absent') return m.library_rich_source_not_supplied();
  if (value.status === 'cleared') return m.library_rich_source_cleared();
  if (value.status === 'unknown')
    return value.sourceValue
      ? m.library_rich_source_unknown_value({ value: value.sourceValue })
      : m.library_rich_source_unknown();
  return m.library_rich_source_timestamp({
    value: value.value,
    precision:
      value.precision === 'year'
        ? m.library_rich_entry_precision_year()
        : value.precision === 'month'
          ? m.library_rich_entry_precision_month()
          : value.precision === 'day'
            ? m.library_rich_entry_precision_day()
            : value.precision === 'minute'
              ? m.library_rich_entry_precision_minute()
              : value.precision === 'second'
                ? m.library_rich_entry_precision_second()
                : m.library_rich_entry_precision_fraction(),
    zone:
      value.zone === 'utc'
        ? m.library_rich_entry_zone_utc()
        : value.zone === 'offset'
          ? m.library_rich_entry_zone_offset()
          : m.library_rich_entry_zone_unknown(),
  });
}

type AnnotationWorkspaceProps = {
  draft: AnnotationDraft;
  issues: AnnotationIssues;
  disabled: boolean;
  reviewDisabled: boolean;
  canDiscard: boolean;
  refs: AnnotationEditorRefs;
  confirmation: AnnotationConfirmation | null;
  submitted: boolean;
  blocked: boolean;
  savedEntry: PersonalEntry | null;
  localOutcome: 'unchanged' | 'discarded' | null;
  pending: boolean;
  uncertain: boolean;
  denied: boolean;
  missing: boolean;
  conflict: boolean;
  refreshing: boolean;
  reviewLatestAvailable: boolean;
  departure: AnnotationDepartureIntent | null;
  unresolved: boolean;
  sourceOpen: boolean;
  returnFocus: HTMLElement | null;
  onChange: (draft: AnnotationDraft) => void;
  onReview: () => void;
  onAskDiscard: (trigger: HTMLButtonElement) => void;
  onEdit: (field: AnnotationField) => void;
  onSave: () => void;
  onCloseReview: () => void;
  onRetry: () => void;
  onReviewLatest: () => void;
  onRefreshConflict: () => void;
  onStay: () => void;
  onDepartureDiscard: (leave: boolean) => void;
};

type SourceWorkspaceProps = {
  draft: SourceCorrectionDraft | null;
  factsReady: boolean;
  editorKey: string | null;
  baseline: PersonalEntryObservation | null;
  displayed: PersonalEntryObservation | null;
  notice: SourceCorrectionNotice | null;
  conflictRevision: number | null;
  pending: boolean;
  savedBody: PersonalEntrySourceCorrection | null;
  savedObservation: PersonalEntryObservation | null;
  disabled: boolean;
  writeAllowed: boolean;
  viewer: string | null;
  originLifetime: string;
  announceConflict: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onOpen: (observation: PersonalEntryObservation, event: MouseEvent<HTMLButtonElement>) => void;
  onSubmit: (body: PersonalEntrySourceCorrection) => void;
  onRetry: () => void;
  onRefresh: () => void;
  onReviewLatest: () => void;
  onCancel: () => void;
  onEdit: (draft: SourceCorrectionDraft) => void;
};

export type EntryWorkspaceProps = {
  headingRef: RefObject<HTMLHeadingElement | null>;
  applications?: ReactNode;
  subject: { id: string; label: string };
  entry: PersonalEntry;
  diaryHref: string;
  onDiaryClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  annotation: AnnotationWorkspaceProps;
  source: SourceWorkspaceProps;
};

export function EntryWorkspace({
  headingRef,
  subject,
  entry,
  diaryHref,
  onDiaryClick,
  annotation,
  source,
  applications,
}: EntryWorkspaceProps) {
  const requestTarget = useId();
  const awaitingResponse = useRef(false);
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!awaitingResponse.current || (annotation.pending && !annotation.uncertain)) return;
    awaitingResponse.current = false;
    if (document.activeElement === document.body)
      (annotation.savedEntry ? savedHeading.current : retryButton.current)?.focus();
  }, [annotation.savedEntry, annotation.pending, annotation.uncertain]);

  function correctionEditor(baseline: PersonalEntryObservation, current: PersonalEntryObservation | null) {
    return (
      <SourceCorrectionEditor
        key={`${subject.id}:${source.viewer}:${source.originLifetime}:${baseline.provider}:${baseline.recordId}`}
        draft={source.draft}
        baseline={baseline}
        current={current}
        notice={source.notice}
        conflictRevision={source.conflictRevision}
        pending={source.pending}
        savedBody={source.savedBody}
        savedObservation={source.savedObservation}
        disabled={source.disabled}
        onSubmit={source.onSubmit}
        onRetry={source.onRetry}
        onRefresh={source.onRefresh}
        onReviewLatest={source.onReviewLatest}
        onCancel={source.onCancel}
        onEdit={source.onEdit}
      />
    );
  }

  const observations = source.factsReady ? entry.sourceObservations : [];
  const visibleFacts = (item: PersonalEntryObservation) => [
    privacyText(item.privacy),
    timestampText(item.sourceCreated),
    timestampText(item.sourceUpdated),
  ];
  const providers = Map.groupBy(observations, (item) => item.provider);
  const sourcePeers = new Map<string, ReturnType<typeof identityPeers>>();
  for (const [provider, items] of providers) {
    sourcePeers.set(
      provider,
      identityPeers(items, (item) => item.recordId, visibleFacts),
    );
  }

  return (
    <section aria-labelledby="rich-private-entry-heading" className="mt-5">
      {applications}
      <header className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2
            ref={headingRef}
            tabIndex={-1}
            id="rich-private-entry-heading"
            className="scroll-mt-20 text-lg font-semibold"
          >
            {m.library_rich_entry_heading()}
          </h2>
          <p className="h-auto mt-1 break-words text-sm font-medium">{subject.label}</p>
          <p className="mt-1 text-sm text-muted-foreground">{m.library_rich_entry_private_help()}</p>
        </div>
        <a
          className={buttonVariants({ variant: 'outline', className: 'ui-control w-full shrink-0 sm:w-auto' })}
          href={diaryHref}
          onClick={onDiaryClick}
        >
          {m.library_rich_entry_diary_link()}
        </a>
      </header>

      <div className="grid gap-6 pt-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(17rem,0.85fr)]">
        <section aria-label={m.library_annotation_edit_title()} className="min-w-0 space-y-4">
          <div hidden={annotation.confirmation !== null}>
            <AnnotationEditor
              draft={annotation.draft}
              issues={annotation.issues}
              disabled={annotation.disabled}
              reviewDisabled={annotation.reviewDisabled}
              canDiscard={annotation.canDiscard}
              refs={annotation.refs}
              onChange={annotation.onChange}
              onReview={annotation.onReview}
              onDiscard={annotation.onAskDiscard}
            />
          </div>
          {annotation.confirmation ? (
            <AnnotationReview
              subject={subject}
              confirmation={annotation.confirmation}
              submitted={annotation.submitted}
              blocked={annotation.blocked}
              onEdit={annotation.onEdit}
              onSave={() => {
                awaitingResponse.current = true;
                annotation.onSave();
              }}
              onClose={annotation.onCloseReview}
              onDiscard={annotation.onAskDiscard}
            />
          ) : null}

          {annotation.savedEntry ? (
            <AnnotationSaved entry={annotation.savedEntry} heading={savedHeading} target={subject.label} />
          ) : null}
          {annotation.localOutcome ? (
            <p role="status" className="text-sm">
              {annotation.localOutcome === 'unchanged'
                ? m.library_annotation_no_change()
                : m.library_annotation_discarded()}
            </p>
          ) : null}
          {annotation.pending ? (
            <div
              className={annotation.uncertain ? 'space-y-2 rounded-md border p-3' : 'space-y-2'}
              role="status"
              aria-live="polite"
            >
              {annotation.uncertain ? (
                <p id={requestTarget} className="font-medium wrap-anywhere">
                  <bdi>{subject.label}</bdi>
                </p>
              ) : null}
              <p>{annotation.uncertain ? m.library_rich_entry_uncertain() : m.library_annotation_saving()}</p>
              <p className="text-sm text-muted-foreground">{m.library_annotation_pending_help()}</p>
              {annotation.uncertain ? (
                <Button
                  ref={retryButton}
                  aria-describedby={requestTarget}
                  className="ui-control h-auto max-w-full whitespace-normal"
                  type="button"
                  variant="default"
                  onClick={() => {
                    awaitingResponse.current = true;
                    annotation.onRetry();
                  }}
                >
                  {m.library_rich_entry_retry()}
                </Button>
              ) : null}
            </div>
          ) : null}
          {annotation.denied ? <p role="status">{m.library_rich_entry_denied()}</p> : null}
          {annotation.missing ? <p role="status">{m.library_rich_entry_missing()}</p> : null}

          {annotation.conflict ? (
            <div
              role="group"
              aria-label={m.library_rich_entry_conflict()}
              className="space-y-3 rounded-md border border-amber-600 p-3"
            >
              <h3 className="font-semibold">{m.library_rich_entry_conflict()}</h3>
              <dl className="h-auto grid gap-3 break-words sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-sm font-medium">{m.library_rich_entry_note()}</dt>
                  <dd className="mt-1">
                    <AnnotationNote value={entry.note} />
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{m.library_rich_entry_priority()}</dt>
                  <dd className="mt-1">
                    <AnnotationPriority value={entry.priority} />
                  </dd>
                </div>
              </dl>
              {annotation.refreshing ? (
                <p role="status">{m.library_rich_entry_refreshing()}</p>
              ) : annotation.reviewLatestAvailable ? (
                <Button
                  type="button"
                  variant="default"
                  className="ui-control w-full sm:w-auto"
                  onClick={annotation.onReviewLatest}
                >
                  {m.library_rich_entry_review_latest()}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control w-full sm:w-auto"
                  onClick={annotation.onRefreshConflict}
                >
                  {m.library_rich_entry_reload()}
                </Button>
              )}
            </div>
          ) : null}

          <AnnotationDeparture
            intent={annotation.departure}
            unresolved={annotation.unresolved}
            sourceOpen={annotation.sourceOpen}
            diaryHref={diaryHref}
            onStay={annotation.onStay}
            onDiscard={annotation.onDepartureDiscard}
            returnFocus={annotation.returnFocus}
          />
        </section>

        <aside
          aria-labelledby="rich-private-entry-sources-heading"
          className="min-w-0 space-y-4 border-t pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
        >
          <header>
            <h3
              ref={source.headingRef}
              id="rich-private-entry-sources-heading"
              tabIndex={-1}
              className="font-semibold outline-none"
            >
              {m.library_rich_entry_sources()}
            </h3>
            {source.factsReady && entry.sourceObservations.length > 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">{m.library_rich_entry_sources_help()}</p>
            ) : null}
          </header>

          {!source.factsReady ? (
            <p role="status">{m.library_rich_entry_source_retired()}</p>
          ) : entry.sourceObservations.length === 0 ? (
            <p>{m.library_rich_entry_no_sources()}</p>
          ) : (
            <ul role="list" className="divide-y divide-border">
              {entry.sourceObservations.map((observation) => {
                const identity = observation.provider + '\u0000' + observation.recordId;
                const open = source.editorKey === identity;
                const peers = sourcePeers.get(observation.provider)?.get(observation.recordId);
                const multiple = providers.get(observation.provider)!.length > 1;
                const caption = [observation.provider, peers && shortenIdentifier(observation.recordId, peers)]
                  .filter(Boolean)
                  .join(' · ');
                const target = multiple && !peers ? [caption, ...visibleFacts(observation)].join(' · ') : caption;
                return (
                  <li key={identity} className="min-w-0 py-3">
                    <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
                      <h4 className="flex min-w-0 flex-wrap items-center gap-x-2 font-medium [overflow-wrap:anywhere]">
                        <bdi>{observation.provider}</bdi>
                        {peers ? (
                          <ResourceIdentifier
                            value={observation.recordId}
                            label={m.library_rich_entry_record()}
                            peers={peers}
                          />
                        ) : null}
                      </h4>
                      <ResourceDetails
                        label={m.library_insights_exact_details() + ' · ' + caption}
                        triggerLabel={m.library_insights_exact_details() + ' · ' + target}
                        className="text-sm"
                      >
                        <p>{m.library_rich_entry_current_source_revision({ revision: observation.revision })}</p>
                        <dl className="space-y-2">
                          <IdentifierDetail label={m.library_rich_entry_record()} value={observation.recordId} />
                          <div>
                            <dt className="text-muted-foreground">{m.library_rich_entry_native_recorded()}</dt>
                            <dd className="break-words">{observation.recordedAt}</dd>
                          </div>
                        </dl>
                      </ResourceDetails>
                    </div>
                    <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-sm font-medium">{m.library_rich_entry_privacy()}</dt>
                        <dd className="h-auto mt-1 break-words">{privacyText(observation.privacy)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-sm font-medium">{m.library_rich_entry_source_created()}</dt>
                        <dd className="h-auto mt-1 break-words">{timestampText(observation.sourceCreated)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-sm font-medium">{m.library_rich_entry_source_updated()}</dt>
                        <dd className="h-auto mt-1 break-words">{timestampText(observation.sourceUpdated)}</dd>
                      </div>
                    </dl>

                    <Button
                      size="sm"
                      type="button"
                      variant="outline"
                      className="ui-control-sm mt-3 w-full sm:w-auto"
                      disabled={!source.writeAllowed || annotation.pending || source.pending}
                      aria-label={multiple ? m.library_rich_entry_edit_source_facts() + ' · ' + target : undefined}
                      onClick={(event) => source.onOpen(observation, event)}
                    >
                      {m.library_rich_entry_edit_source_facts()}
                    </Button>
                    {open && source.baseline ? correctionEditor(source.baseline, source.displayed) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {source.factsReady && source.editorKey && source.baseline && !source.displayed ? (
            <div className="border-t border-border pt-3">{correctionEditor(source.baseline, null)}</div>
          ) : null}
        </aside>
      </div>
      <span className="sr-only" aria-live="polite">
        {source.announceConflict ? m.library_rich_entry_source_conflict() : ''}
      </span>
    </section>
  );
}
