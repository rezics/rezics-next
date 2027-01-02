import { bulkWorkPending } from './bulk-result-pages';
import { BulkPreviewUpdates, BulkResultUpdates } from './bulk-updates';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { LibraryTitle } from './title';
import type { LibrarySubject } from './subject-summary';
import { getLocale } from '../paraglide/runtime.js';
import { OperationItem, itemLabel } from './bulk-operation-item';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { OperationDetailsLink, OperationTime, phaseLabel } from './bulk-operation-presentation';
import { CollectionAudience } from './bulk-collection-audience';
import { CollectionMoveChooser } from './collections/editor/collection-move-chooser';
import type { CollectionDestination } from './collections/reader/collection-read';
import { useCollectionOwnerCurrent } from './collections/collection-owner-current';
import {
  captureFilteredAdd,
  FilteredAddJourney,
  type FilteredAddSource,
  type FilteredAddState,
} from './bulk-filtered-add';
import { filteredAddPort, filteredAddReader } from './bulk-filtered-add-server';

type Props = {
  source: FilteredAddSource;
  sourceTitle?: string;
  members?: { subject: LibrarySubject | null }[] | undefined;
  address: string;
  disabled?: boolean;
  isCurrent?: () => boolean;
};

/** The route supplies the admitted predicate, never any loaded or accumulated Members rows. */
export function BulkFilteredAdd(props: Props) {
  const owner = useCollectionOwnerCurrent(JSON.stringify([props.address, props.source]));
  if (!owner.subject) return null;
  return <FilteredAddLifetime key={owner.lifetime} {...props} owner={owner} />;
}

function stateMessage(phase: FilteredAddState['phase']) {
  switch (phase) {
    case 'preparing':
      return m.library_filtered_add_preparing();
    case 'preview_uncertain':
      return m.library_filtered_add_preview_uncertain();
    case 'confirmation_uncertain':
      return m.library_filtered_add_confirmation_uncertain();
    case 'unsupported':
      return m.library_filtered_add_unsupported();
    case 'limit':
      return m.library_filtered_add_limit();
    case 'changed':
      return m.library_filtered_add_changed();
    case 'forbidden':
      return m.library_filtered_add_forbidden();
    case 'unavailable':
      return m.library_filtered_add_unavailable();
    case 'previewing':
    case 'confirming':
      return m.library_filtered_add_working();
    default:
      return null;
  }
}
function reasonLabel(reason: string) {
  switch (reason) {
    case 'collection_full':
      return m.library_filtered_add_full();
    case 'authority_lost':
    case 'target_denied':
      return m.library_filtered_add_authority();
    case 'revision_mismatch':
    case 'incarnation_mismatch':
    case 'missing_target':
      return m.library_filtered_add_stale();
    case 'dependency_unavailable':
      return m.library_filtered_add_dependency();
    default:
      return m.library_filtered_add_failed();
  }
}
type StageFocusAction = {
  id: number;
  stage: 'review' | 'journey';
  trigger: HTMLButtonElement;
  activeBefore: Element | null;
};

function visibleHeading(heading: HTMLHeadingElement | null): heading is HTMLHeadingElement {
  if (
    !heading?.isConnected ||
    heading.getClientRects().length === 0 ||
    heading.closest('[hidden], [aria-hidden="true"]')
  )
    return false;
  const style = heading.ownerDocument.defaultView?.getComputedStyle(heading);
  return style?.display !== 'none' && style?.visibility !== 'hidden';
}

function FilteredAddLifetime({
  source,
  sourceTitle,
  members,
  disabled = false,
  isCurrent,
  owner,
}: Props & {
  owner: ReturnType<typeof useCollectionOwnerCurrent>;
}) {
  const live = useRef(false);
  const latest = useRef({ owner, disabled, isCurrent });
  latest.current = { owner, disabled, isCurrent };
  const journeyRef = useRef<FilteredAddJourney | null>(null);
  const displayCurrent = useRef<() => boolean>(() => false);
  const reviewCurrent = useRef<() => boolean>(() => false);
  const [journey, setJourney] = useState<FilteredAddJourney | null>(null);
  const [destination, setDestination] = useState<CollectionDestination | null>(null);
  const [issue, setIssue] = useState<'limit' | 'unsupported' | 'changed' | null>(null);
  const [chooserEpoch, setChooserEpoch] = useState(0);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const destinationHeading = useRef<HTMLHeadingElement>(null);
  const focusActionId = useRef(0);
  const focusAction = useRef<StageFocusAction | null>(null);
  const [, rerender] = useState(0);
  const current = () => live.current && latest.current.owner.isCurrent() && (latest.current.isCurrent?.() ?? true);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      journeyRef.current?.retire();
    };
  }, []);
  useLayoutEffect(() => {
    const action = focusAction.current;
    if (!action) return;
    const stage = journey ? 'journey' : 'review';
    if (action.stage !== stage) {
      focusAction.current = null;
      return;
    }
    const actionIsCurrent =
      live.current &&
      action.id === focusActionId.current &&
      current() &&
      (stage === 'journey' ? journeyRef.current === journey : journeyRef.current === null);
    if (!actionIsCurrent) {
      focusAction.current = null;
      return;
    }
    const active = action.trigger.ownerDocument.activeElement;
    const focusStayedWithAction =
      active === action.activeBefore ||
      (action.activeBefore === action.trigger &&
        !action.trigger.isConnected &&
        active === action.trigger.ownerDocument.body);
    focusAction.current = null;
    if (!focusStayedWithAction) return;
    const target =
      stage === 'journey'
        ? [destinationHeading.current, stageHeading.current].find(visibleHeading)
        : [stageHeading.current].find(visibleHeading);
    target?.focus();
  }, [journey, chooserEpoch, journey?.state.phase]);
  const previewAllowed = () =>
    current() &&
    !latest.current.disabled &&
    latest.current.owner.operationCurrent('library_operation.preview') &&
    !!latest.current.owner.credential();
  const confirmAllowed = () =>
    current() &&
    latest.current.owner.operationCurrent('library_operation.confirm') &&
    !!latest.current.owner.credential();
  const readAllowed = () =>
    current() &&
    latest.current.owner.operationCurrent('library_operation.get') &&
    latest.current.owner.operationCurrent('library_operation.outcomes');
  function review(trigger: HTMLButtonElement) {
    if (!previewAllowed() || !destination || journeyRef.current) return;
    const captured = captureFilteredAdd(source, destination);
    if (!captured.ok) {
      setIssue(captured.reason);
      return;
    }
    const origin = owner;
    displayCurrent.current = origin.isCurrent;
    reviewCurrent.current = origin.isCurrent;
    const originCurrent = isCurrent;
    const value = new FilteredAddJourney(
      captured,
      () => live.current && origin.isOwnerCurrent() && (originCurrent?.() ?? true),
      () =>
        journeyRef.current?.state.phase === 'previewed' || journeyRef.current?.state.phase === 'confirmation_uncertain'
          ? confirmAllowed()
          : previewAllowed(),
      {
        ...filteredAddPort,
        read: async (id, cursor) => {
          if (!readAllowed()) return { state: 'forbidden' };
          const readOrigin = latest.current.owner;
          const result = await filteredAddReader(origin.subject!)(id, cursor);
          if (!readOrigin.isCurrent()) return { state: 'unavailable' };
          if (result.state === 'ready') displayCurrent.current = readOrigin.isCurrent;
          return result;
        },
      },
      () => {
        if (live.current) rerender((revision) => revision + 1);
      },
      () => origin.isCurrent(),
    );
    journeyRef.current = value;
    focusAction.current = {
      id: ++focusActionId.current,
      stage: 'journey',
      trigger,
      activeBefore: trigger.ownerDocument.activeElement,
    };
    setJourney(value);
    setIssue(null);
    void value.preview(owner.credential()!);
  }
  const state = journey?.state;
  const operation = displayCurrent.current() ? state?.operation : undefined;
  const page =
    displayCurrent.current() && readAllowed() && state?.read?.state === 'ready' ? state.read.page : undefined;
  const busy = state?.phase === 'previewing' || state?.phase === 'confirming' || state?.reading;
  const reviewing = state?.phase === 'previewed';
  const observing = reviewing || state?.phase === 'confirmed' || state?.phase === 'confirmation_uncertain';
  function confirm(trigger: HTMLButtonElement) {
    if (!journey || busy || !confirmAllowed() || (reviewing && readAllowed() && !state?.read)) return;
    focusAction.current = {
      id: ++focusActionId.current,
      stage: 'journey',
      trigger,
      activeBefore: trigger.ownerDocument.activeElement,
    };
    void journey.confirm();
  }
  const uncertain = state?.phase === 'preview_uncertain' || state?.phase === 'confirmation_uncertain';
  const staleReview = (reviewing || state?.phase === 'preparing') && !reviewCurrent.current();
  const notice = staleReview
    ? stateMessage('changed')
    : state
      ? stateMessage(state.phase)
      : issue
        ? stateMessage(issue)
        : null;
  if (!owner.isCurrent() || !(isCurrent?.() ?? true)) return null;
  return (
    <section
      aria-label={m.library_filtered_add_heading()}
      className={`min-w-0 space-y-3 border-t pt-4${journey ? ' rounded-xl border p-3' : ''}`}
    >
      <h2 ref={stageHeading} tabIndex={-1} className="font-semibold">
        {m.library_filtered_add_heading()}
      </h2>
      {!observing || reviewing ? <p>{m.library_filtered_add_population()}</p> : null}
      {journey ? (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {sourceTitle
            ? m.library_bulk_occurrence_remove_source({ title: sourceTitle })
            : m.library_filtered_add_source()}
        </p>
      ) : null}
      {source.filter === undefined ? null : (
        <details>
          <LibraryDisclosureSummary>{m.library_filtered_add_filter()}</LibraryDisclosureSummary>
          <pre className="whitespace-pre-wrap break-all">
            {journey?.capture.request.selection.filter ?? JSON.stringify(source.filter)}
          </pre>
        </details>
      )}
      {!journey ? (
        <>
          <CollectionMoveChooser
            key={chooserEpoch}
            sourceId=""
            placement={false}
            current={current}
            disabled={!previewAllowed()}
            onChange={(choice) => {
              if (!current()) return;
              setIssue(null);
              setDestination(choice?.destination ?? null);
            }}
          />
          {destination ? (
            <p role="status" className="flex flex-wrap items-baseline gap-x-3 [overflow-wrap:anywhere]">
              {m.library_filtered_add_destination({ title: destination.title })}
              <CollectionAudience visibility={destination.visibility} previewed={false} />
            </p>
          ) : null}
          <Button
            className="ui-control"
            type="button"
            disabled={!destination || !previewAllowed()}
            onClick={(event) => review(event.currentTarget)}
          >
            {m.library_filtered_add_preview()}
          </Button>
        </>
      ) : (
        <>
          <h3 ref={destinationHeading} tabIndex={-1} className="scroll-mt-28 break-words font-medium">
            {m.library_filtered_add_destination({
              title: journey.capture.destination.title,
            })}
          </h3>
          <p>
            <CollectionAudience visibility={journey.capture.destination.visibility} previewed={!!state?.operation} />
          </p>
          {operation ? (
            <>
              {reviewing ? (
                <div className="space-y-1">
                  <p>{m.library_filtered_add_count({ count: operation.counts.targets })}</p>
                  <p className="text-sm text-muted-foreground">
                    {m.library_filtered_status_execution_deadline()} · <OperationTime value={operation.expiresAt} />
                  </p>
                </div>
              ) : (
                <div role="status" className="space-y-1">
                  <p className="font-medium">{phaseLabel(operation.phase)}</p>
                  <p className="text-sm tabular-nums">
                    {m.library_filtered_add_progress({
                      added: operation.counts.applied,
                      skipped: operation.counts.no_effect,
                      failed:
                        operation.counts.conflict +
                        operation.counts.denied +
                        operation.counts.failed +
                        operation.counts.cancelled,
                      pending: operation.counts.pending + operation.counts.reconciling,
                    })}
                  </p>
                </div>
              )}
              {operation.reason ? <p role="status">{reasonLabel(operation.reason)}</p> : null}
            </>
          ) : null}
          {notice ? <p role="status">{notice}</p> : null}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {state && previewAllowed() && reviewCurrent.current() ? (
              <BulkPreviewUpdates
                retryAfterMs={state.retryAfterMs}
                phase={state.phase}
                busy={!!busy}
                update={() => void journey.preview(owner.credential()!)}
              />
            ) : null}
            {['unavailable', 'preview_uncertain'].includes(state?.phase ?? '') ? (
              <Button
                className="ui-control"
                type="button"
                disabled={!previewAllowed() || busy}
                onClick={() => void journey.preview(owner.credential()!)}
              >
                {m.library_filtered_add_retry()}
              </Button>
            ) : null}
            {state?.phase === 'confirmation_uncertain' ? (
              <Button
                className="ui-control"
                type="button"
                disabled={!confirmAllowed() || busy || staleReview}
                onClick={(event) => confirm(event.currentTarget)}
              >
                {m.library_filtered_add_retry_confirmation()}
              </Button>
            ) : null}
            {state?.operation && operation && observing && readAllowed() && (!state.read || page) ? (
              <BulkResultUpdates
                operation={operation}
                observed={!!page}
                busy={!!busy}
                update={() => void journey.read(state.request?.cursor)}
              />
            ) : state?.operation && (!operation || (state.read && !page)) ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={!readAllowed() || busy}
                onClick={() => void journey.read(state.request?.cursor)}
              >
                {m.library_filtered_add_refresh()}
              </Button>
            ) : null}
          </div>
          {state?.read && state.read.state !== 'ready' ? (
            <p role="alert">{m.library_filtered_add_unavailable()}</p>
          ) : null}
          {page ? (
            <>
              <PreviewScope>
                <ol className="divide-y border-y">
                  {page.outcomes.map((outcome) => {
                    const subject =
                      outcome.state === 'denied'
                        ? null
                        : members?.find(({ subject }) => subject?.id === outcome.subjectId)?.subject;
                    return (
                      <li key={outcome.ordinal}>
                        <OperationItem
                          outcome={outcome}
                          title={
                            subject ? (
                              <>
                                <LibraryTitle label={subject.label} locale={getLocale()} /> ·{' '}
                                {itemLabel(outcome.ordinal)}
                              </>
                            ) : null
                          }
                          appliedLabel={m.library_filtered_add_added()}
                          noEffectLabel={m.library_filtered_add_skipped()}
                        />
                      </li>
                    );
                  })}
                </ol>
              </PreviewScope>
              <VisitedPageNavigation
                section={m.library_filtered_add_heading()}
                busy={!readAllowed() || !!busy}
                {...cursorPageNavigation(
                  state?.pages ?? firstCursorPage(),
                  page.next,
                  (pages) => void journey.read(pages.at(-1)?.cursor),
                )}
              />
            </>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {reviewing && operation && operation.counts.targets > 0 ? (
              <Button
                className="ui-control"
                type="button"
                disabled={!confirmAllowed() || busy || staleReview || (readAllowed() && !state?.read)}
                onClick={(event) => confirm(event.currentTarget)}
              >
                {m.library_filtered_add_confirm()}
              </Button>
            ) : null}
            {operation && !reviewing && readAllowed() ? <OperationDetailsLink id={operation.id} /> : null}
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={
                busy || uncertain || (state?.phase === 'confirmed' && (!operation || bulkWorkPending(operation)))
              }
              onClick={(event) => {
                if (!current() || busy || uncertain) return;
                focusAction.current = {
                  id: ++focusActionId.current,
                  stage: 'review',
                  trigger: event.currentTarget,
                  activeBefore: event.currentTarget.ownerDocument.activeElement,
                };
                journey.retire();
                journeyRef.current = null;
                setJourney(null);
                setDestination(null);
                setIssue(null);
                setChooserEpoch((epoch) => epoch + 1);
              }}
            >
              {m.library_filtered_add_new_review()}
            </Button>
          </div>
        </>
      )}
      {!journey && notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}
