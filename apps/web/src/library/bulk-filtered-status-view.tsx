import { BulkPreviewUpdates, BulkResultUpdates } from './bulk-updates';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { ResourceIdentifier } from '../resource-identifier';
import { OperationItem } from './bulk-operation-item';
import { OperationDetailsLink, OperationTime } from './bulk-operation-presentation';
import { LibraryTitle } from './title';
import type { LibrarySubject } from './subject-summary';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { FilterDocument } from '@rezics/filter';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import type { LibraryStateChoice } from './profiles';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useCollectionOwnerCurrent } from './collections/collection-owner-current';
import { libraryEntryStateWrite } from './shelf/shelf-params';
import { readBulkOperation } from './bulk-operation-recovery-server';
import {
  captureFilteredStatusCommand,
  previewFilteredStatus,
  confirmFilteredStatus,
} from './bulk-filtered-status-server';
import { captureFilteredStatus, FilteredStatusJourney, type FilteredStatusSender } from './bulk-filtered-status';

const sender: FilteredStatusSender = {
  capture: (data) => captureFilteredStatusCommand({ data, headers: new Headers(data.headers) }),
  preview: (data) => previewFilteredStatus({ data, headers: new Headers(data.headers) }),
  confirm: (data) => confirmFilteredStatus({ data, headers: new Headers(data.headers) }),
  read: (data) => readBulkOperation({ data }),
};
type Source = {
  id: string;
  title: string;
  statusChoices?: LibraryStateChoice[];
  members?: { subject: LibrarySubject | null }[];
  filteredMembers?: { subject: LibrarySubject | null }[];
  filter?: FilterDocument | undefined;
  visibility?: string | null | undefined;
  filterStatus?: string | undefined;
  filterIgnored?: string[] | undefined;
};
type FocusStage = 'preview' | 'confirm' | 'read';
type FocusIntent = {
  stage: FocusStage;
  activator: HTMLElement | null;
  beforePhase: string | null;
  beforeRead: unknown;
};

/** Reader action, independent of loaded selection and editor operations. */
export function CollectionFilteredStatus({
  page,
  address,
  ready,
  isCurrent,
}: {
  page: Source;
  address: string;
  ready: boolean;
  isCurrent?: (() => boolean) | undefined;
}) {
  const locale = getLocale();
  const owner = useCollectionOwnerCurrent(address);
  const signature = JSON.stringify([
    address,
    locale,
    page.id,
    page.filter,
    page.filterIgnored,
    page.filterStatus,
    ready,
    page.visibility,
  ]);
  return (
    <FilteredStatusForm
      key={JSON.stringify([signature, owner.lifetime])}
      page={page}
      owner={owner}
      sourceCurrent={isCurrent}
      ready={ready && !page.filterStatus && !page.filterIgnored?.length}
    />
  );
}
function FilteredStatusForm({
  page,
  owner,
  ready,
  sourceCurrent,
}: {
  page: Source;
  owner: ReturnType<typeof useCollectionOwnerCurrent>;
  ready: boolean;
  sourceCurrent: (() => boolean) | undefined;
}) {
  const id = useId();
  const [requestedState, setRequestedState] = useState('');
  const [journey, setJourney] = useState<FilteredStatusJourney | null>(null);
  const [, render] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const latest = useRef(owner);
  latest.current = owner;
  const mounted = useRef(false);
  const intent = useRef<FilteredStatusJourney | null>(null);
  const focusRegion = useRef<HTMLElement | null>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      focusIntent.current = null;
      intent.current?.retire();
    };
  }, []);
  useLayoutEffect(() => {
    const retireOnMove = (event: FocusEvent) => {
      const pending = focusIntent.current;
      const next = event.target;
      if (
        !pending ||
        !(next instanceof HTMLElement) ||
        next === document.body ||
        next === document.documentElement ||
        next === pending.activator
      )
        return;
      focusIntent.current = null;
    };
    document.addEventListener('focusin', retireOnMove);
    return () => document.removeEventListener('focusin', retireOnMove);
  }, []);
  useLayoutEffect(() => {
    const pending = focusIntent.current;
    const currentState = journey?.state;
    if (!pending) return;
    if (!currentState || currentState.phase === 'retired') {
      focusIntent.current = null;
      return;
    }
    const changed =
      pending.stage === 'read'
        ? !currentState.reading && currentState.read !== pending.beforeRead
        : pending.stage === 'confirm'
          ? currentState.phase !== pending.beforePhase &&
            ['confirming', 'confirmation_uncertain', 'confirmed'].includes(currentState.phase)
          : currentState.phase !== pending.beforePhase;
    if (!changed) return;
    const target = focusRegion.current;
    if (!target?.isConnected) return;
    focusIntent.current = null;
    target.focus();
  });
  const captureFocusIntent = (stage: FocusStage, activator: HTMLElement | null) => {
    focusIntent.current = {
      stage,
      activator,
      beforePhase: journey?.state.phase ?? null,
      beforeRead: journey?.state.read,
    };
  };
  const current = () => mounted.current && latest.current.isCurrent() && ready && (sourceCurrent?.() ?? true);
  const write = (kind: 'preview' | 'confirm') =>
    current() &&
    !!latest.current.credential() &&
    latest.current.operationCurrent(kind === 'preview' ? 'library_operation.preview' : 'library_operation.confirm');
  function prepare(activator: HTMLElement | null) {
    if (!selected || !write('preview') || intent.current || !owner.subject) return;
    try {
      const capture = captureFilteredStatus(page.id, page.filter, requestedState);
      const owning = owner.isOwnerCurrent;
      const value = new FilteredStatusJourney(
        capture,
        owner.subject,
        {
          'x-csrf-token': owner.credential()!,
          'accept-language': getLocale(),
        },
        sender,
        () => mounted.current && owning() && (sourceCurrent?.() ?? true),
        (kind) =>
          kind === 'read'
            ? current() &&
              latest.current.operationCurrent('library_operation.get') &&
              latest.current.operationCurrent('library_operation.outcomes')
            : write(kind),
        () => {
          if (mounted.current) render((n) => n + 1);
        },
        () => latest.current.isCurrent,
      );
      intent.current = value;
      setJourney(value);
      setInvalid(false);
      captureFocusIntent('preview', activator);
      void value.preview();
    } catch {
      setInvalid(true);
    }
  }
  const state = journey?.state;
  const operation = journey?.visible ? state?.operation : undefined;
  const busy = state?.phase === 'previewing' || state?.phase === 'confirming' || state?.reading;
  const canRead =
    current() &&
    owner.operationCurrent('library_operation.get') &&
    owner.operationCurrent('library_operation.outcomes');
  const result = canRead ? state?.read : undefined;
  const observing =
    (state?.phase === 'previewed' && !result) ||
    state?.phase === 'confirmed' ||
    state?.phase === 'confirmation_uncertain';
  const choices = page.statusChoices ?? [];
  const selected = choices.find(({ id }) => id === requestedState);
  const canPrepare = write('preview') && choices.length > 0;
  const locked = !!state && ['confirming', 'confirmation_uncertain', 'confirmed'].includes(state.phase);
  const counts = operation?.counts;
  const summary = counts
    ? ([
        [m.library_filtered_status_applied(), counts.applied],
        [m.library_filtered_status_unchanged(), counts.no_effect],
        [m.library_filtered_status_changed(), counts.conflict],
        [m.library_filtered_status_denied(), counts.denied],
        [m.library_filtered_status_failed(), counts.failed],
        [m.library_filtered_status_cancelled(), counts.cancelled],
        [m.library_filtered_status_pending(), counts.pending + counts.reconciling],
      ] as const)
    : [];
  return (
    <section
      ref={focusRegion}
      tabIndex={-1}
      className="space-y-3 scroll-mt-20 [overflow-wrap:anywhere] focus-visible:outline-offset-4"
      aria-labelledby={`${id}-heading`}
      aria-busy={busy}
    >
      <h2 id={`${id}-heading`} className="font-semibold">
        {m.library_filtered_status_heading()}
      </h2>
      {!locked ? <p className="text-sm">{m.library_filtered_status_scope()}</p> : null}
      <p className="text-sm text-muted-foreground">
        {m.library_filtered_status_source()}: {page.title}
      </p>
      {!locked ? (
        <p id={`${id}-help`} className="text-sm">
          {m.library_filtered_status_state_help()}
        </p>
      ) : null}
      {!locked ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            prepare(document.activeElement instanceof HTMLElement ? document.activeElement : null);
          }}
        >
          <div className="min-w-0 max-w-full space-y-1">
            <label htmlFor={`${id}-state`}>{m.library_filtered_status_state()}</label>
            <ChoiceField
              id={`${id}-state`}
              value={requestedState}
              disabled={!canPrepare && !journey}
              aria-describedby={`${id}-help`}
              onValueChange={(value) => {
                focusIntent.current = null;
                intent.current?.retire();
                intent.current = null;
                setJourney(null);
                setInvalid(false);
                setRequestedState(value);
              }}
              items={[
                { value: '', label: m.library_selection_choose() },
                ...choices.map(({ id, label }) => ({ value: id, label: label.text, lang: label.lang })),
              ]}
            />
          </div>
          <Button
            className="ui-control"
            type="submit"
            variant="outline"
            disabled={!canPrepare || !selected || !libraryEntryStateWrite(requestedState) || !!journey}
          >
            {m.library_filtered_status_prepare()}
          </Button>
        </form>
      ) : null}
      {!ready ? (
        <p role="status">{m.library_filtered_status_unavailable()}</p>
      ) : !canPrepare && !journey ? (
        <p role="status">{m.library_selection_status_unavailable()}</p>
      ) : null}
      {invalid ? <p role="alert">{m.library_filtered_status_invalid()}</p> : null}
      {state?.phase === 'previewing' ? <p role="status">{m.library_filtered_status_preparing()}</p> : null}
      {state &&
      ['preparing', 'unsupported', 'denied', 'limit', 'unavailable', 'preview_uncertain'].includes(state.phase) ? (
        <div role="status">
          <p>
            {state.phase === 'preparing'
              ? m.library_filtered_status_preparing()
              : state.phase === 'unsupported'
                ? m.library_filtered_status_unsupported()
                : state.phase === 'denied'
                  ? m.library_filtered_status_denied()
                  : state.phase === 'limit'
                    ? m.library_filtered_status_limit()
                    : state.phase === 'preview_uncertain'
                      ? m.library_filtered_status_preview_uncertain()
                      : m.library_filtered_status_unavailable()}
          </p>
          {['unavailable', 'preview_uncertain'].includes(state.phase) ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="outline"
              size="sm"
              disabled={!write('preview') || busy}
              onClick={(event) => {
                captureFocusIntent('preview', event.currentTarget);
                void journey?.preview();
              }}
            >
              {m.library_filtered_status_retry_preview()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state && canPrepare ? (
        <BulkPreviewUpdates
          retryAfterMs={state.retryAfterMs}
          phase={state.phase}
          busy={!!busy}
          update={() => void journey?.preview()}
        />
      ) : null}
      {result && result.state !== 'ready' ? (
        <p role="status">
          {result.state === 'expired' ? m.library_filtered_status_expired() : m.library_filtered_status_unavailable()}
        </p>
      ) : null}
      {state?.operation && !operation ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={!canRead || busy}
          onClick={(event) => {
            captureFocusIntent('read', event.currentTarget);
            void journey?.read(state?.request?.cursor);
          }}
        >
          {m.library_filtered_status_read()}
        </Button>
      ) : null}
      {operation && current() ? (
        <div className="space-y-3">
          {state?.phase === 'previewed' ? (
            <>
              <h3 className="font-semibold">{m.library_filtered_status_complete_preview()}</h3>
              <p className="text-sm text-muted-foreground">{m.library_filtered_status_help()}</p>
            </>
          ) : null}
          <p>{m.library_filtered_status_targets({ count: operation.counts.targets })}</p>
          <p>
            {m.library_filtered_status_state()}: {selected?.label.text ?? journey!.capture.state}
          </p>
          <details className="text-sm text-muted-foreground">
            <LibraryDisclosureSummary>{m.catalogue_technical_details()}</LibraryDisclosureSummary>
            <p>
              {m.bulk_operation_identity()}{' '}
              <ResourceIdentifier value={operation.id} label={m.bulk_operation_identity()} full />
            </p>
            <p>{m.library_filtered_status_predicate()}</p>
            <pre className="whitespace-pre-wrap break-all">
              {operation.selectionSource?.filter ?? m.library_filtered_status_no_predicate()}
            </pre>
          </details>
          {state?.phase !== 'confirmed' ? (
            <p className="text-sm text-muted-foreground">
              {m.library_filtered_status_execution_deadline()}: <OperationTime value={operation.expiresAt} />
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {m.library_filtered_status_results_deadline()}: <OperationTime value={operation.resultsExpireAt} />
          </p>
          {state?.phase === 'previewed' ? (
            <Button
              className="ui-control-sm"
              type="button"
              size="sm"
              disabled={!write('confirm') || !journey?.canConfirm || busy}
              onClick={(event) => {
                captureFocusIntent('confirm', event.currentTarget);
                void journey?.confirm();
              }}
            >
              {m.library_filtered_status_confirm()}
            </Button>
          ) : null}
          {state?.phase === 'confirming' ? <p role="status">{m.library_filtered_status_confirming()}</p> : null}
          {state?.phase === 'confirmation_uncertain' ? (
            <div role="status">
              <p>{m.library_filtered_status_confirmation_uncertain()}</p>
              <Button
                className="ui-control-sm"
                type="button"
                size="sm"
                disabled={!write('confirm') || busy}
                onClick={(event) => {
                  captureFocusIntent('confirm', event.currentTarget);
                  void journey?.confirm();
                }}
              >
                {m.library_filtered_status_retry_confirm()}
              </Button>
            </div>
          ) : null}
          <p role="status">
            {operation.phase === 'preview'
              ? m.library_filtered_status_awaiting_confirmation()
              : operation.phase === 'completed' || operation.phase === 'completed_with_errors'
                ? m.library_filtered_status_finished()
                : ['cancelled', 'stopped', 'expired'].includes(operation.phase)
                  ? m.library_filtered_status_stopped()
                  : m.library_filtered_status_running()}
          </p>
          {operation.phase !== 'preview' ? (
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
              {summary.map(([label, count]) =>
                count > 0 ? <li key={label}>{m.library_bulk_status_result_count({ status: label, count })}</li> : null,
              )}
            </ul>
          ) : null}
          {state?.phase === 'confirmed' && canRead ? <OperationDetailsLink id={operation.id} /> : null}
          {observing && canRead && (!result || result.state === 'ready') ? (
            <BulkResultUpdates
              operation={operation}
              observed={!!result}
              busy={!!busy}
              update={() => void journey?.read(state?.request?.cursor)}
            />
          ) : !result || result.state !== 'ready' ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="outline"
              size="sm"
              disabled={!canRead || busy}
              onClick={(event) => {
                captureFocusIntent('read', event.currentTarget);
                void journey?.read(state?.request?.cursor);
              }}
            >
              {m.library_filtered_status_read()}
            </Button>
          ) : null}
          {result?.state === 'ready' ? (
            <>
              <ol className="divide-y border-y">
                {result.page.outcomes.map((outcome) => {
                  const subject = (page.filteredMembers ?? page.members)?.find(
                    ({ subject }) => subject?.id === outcome.subjectId,
                  )?.subject;
                  return (
                    <li key={outcome.ordinal}>
                      <OperationItem
                        outcome={outcome}
                        title={subject ? <LibraryTitle label={subject.label} locale={getLocale()} /> : null}
                      />
                    </li>
                  );
                })}
              </ol>
              <VisitedPageNavigation
                section={m.library_filtered_status_heading()}
                busy={!canRead || !!busy}
                {...cursorPageNavigation(state?.pages ?? firstCursorPage(), result.page.next, (pages, trigger) => {
                  captureFocusIntent('read', trigger);
                  void journey?.read(pages.at(-1)?.cursor);
                })}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
