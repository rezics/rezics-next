import { useCatalogueLifetime, type CandidateSessionLease } from '../../subject/candidate-lifetime';
import { useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type MouseEvent, type Ref } from 'react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Button } from '@rezics/ui/shadcn/button';
import { Link2 } from 'lucide-react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { SubjectFrame, ViewHeading } from '../pages/subject-frame';
import { viewTabLabels } from '../pages/route-support';
import { RelationHistorySelectionView } from '../pages/subject-history-view';
import type { RelationHistorySelection } from '../pages/subject-history';
import type { CurrentCandidateAddress, CurrentCorrectionAddress } from './subject-changes-navigation';
import {
  appendChangePage,
  firstChangePage,
  saveSubjectChangesReturn,
  subjectRevisionHref,
  type ChangePageHistory,
  type SubjectChangesReturn,
  type SubjectRevisionAddress,
} from './subject-changes-navigation';
import { m } from '../../paraglide/messages.js';
import {
  changesState,
  type ChangesFailure,
  type ChangesState,
  type ChangesTransport,
  type RevisionRow,
} from './subject-changes';
import { ChangeExplanation } from './subject-changes-explanation';
export { ChangeExplanation };

type FocusResult =
  | {
      kind: 'batch';
      rows: RevisionRow[];
      next: string | null;
    }
  | { kind: 'detail' | 'failure' };

type ChangeAction = MouseEvent<HTMLButtonElement>;
type FocusIntent = { opener: HTMLButtonElement; cancel: () => void };

type Props = {
  rootRef?: Ref<HTMLElement>;
  focusResult?: FocusResult | undefined;
  state: ChangesState;
  exact?: SubjectRevisionAddress;
  currentPageHasAdoptions?: boolean | undefined;
  onFilterChange?: () => void;
  locale: string;
  currentHref?: string;
  onMore?: (event: ChangeAction) => void;
  onSelect?: (revision: number, event: ChangeAction) => void;
  onRetry?: (event: ChangeAction) => void;
  onDetailRetry?: (event: ChangeAction) => void;
  onReviewCandidate?: (address: CurrentCandidateAddress, href: string, revision: number) => boolean;
  onCorrectCurrent?: (address: CurrentCorrectionAddress, href: string, revision: number) => boolean;
  returnUnavailable?: boolean;
  historyTruncated?: boolean;
  onStartOver?: () => void;
  relationSelection?: RelationHistorySelection;
};
const actionClassName =
  'relative z-10 h-auto min-h-11 min-w-11 max-w-full whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const currentLinkClassName =
  'relative z-10 inline-flex min-h-11 min-w-11 max-w-full items-center whitespace-normal underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function Failure({ failure, locale }: { failure: ChangesFailure; locale: string }) {
  const o = { locale: locale as never };
  return (
    <p role="alert">
      {failure.kind === 'missing'
        ? m.changes_missing({}, o)
        : failure.kind === 'denied'
          ? m.changes_denied({}, o)
          : failure.kind === 'invalid'
            ? m.changes_invalid({}, o)
            : failure.kind === 'conflict'
              ? m.changes_conflict({}, o)
              : failure.kind === 'preparing'
                ? m.changes_preparing({}, o)
                : m.changes_unavailable({}, o)}
    </p>
  );
}
type EventFilter = 'all' | 'adoptions' | 'proposals' | 'reviews';

function revisionKind(kind: string, locale: string) {
  const o = { locale: locale as never };
  switch (kind) {
    case 'propose':
      return m.changes_proposal({}, o);
    case 'accept':
      return m.changes_acceptance({}, o);
    case 'reject':
      return m.changes_rejection({}, o);
    case 'adopt':
      return m.changes_adoption({}, o);
    default:
      return m.changes_recorded({}, o);
  }
}

function isAdoption(row: RevisionRow) {
  return row.kind === 'adopt';
}

function matchingRows(rows: RevisionRow[], filter: EventFilter) {
  if (filter === 'all') return rows;
  if (filter === 'adoptions') return rows.filter(isAdoption);
  if (filter === 'proposals') return rows.filter((row) => row.kind === 'propose');
  return rows.filter((row) => row.kind === 'accept' || row.kind === 'reject');
}

function RevisionFilters({
  filter,
  onChange,
  busy,
  locale,
  listId,
  shown,
  loaded,
}: {
  filter: EventFilter;
  onChange: (filter: EventFilter) => void;
  busy: boolean;
  locale: string;
  listId: string;
  shown: number;
  loaded: number;
}) {
  const o = { locale: locale as never };
  const id = useId();
  const [tabStop, setTabStop] = useState<EventFilter>('adoptions');
  const toolbar = useRef<HTMLDivElement>(null);
  const number = new Intl.NumberFormat(locale);
  const options = [
    { value: 'proposals', label: m.wikitimeline_proposals({}, o) },
    { value: 'reviews', label: m.wikitimeline_reviews({}, o) },
  ] as const;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div
        ref={toolbar}
        role="toolbar"
        aria-label={m.wikitimeline_filter({}, o)}
        aria-describedby={`${id}-scope`}
        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          if (!['Home', 'End', 'ArrowRight', 'ArrowLeft'].includes(event.key)) return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="checkbox"], button'));
          const index = controls.findIndex((control) => control === event.target);
          if (index < 0) return;
          const rtl = event.currentTarget.matches(':dir(rtl)');
          let next: number;
          if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = controls.length - 1;
          else if (event.key === 'ArrowRight') next = index + (rtl ? -1 : 1);
          else next = index + (rtl ? 1 : -1);
          event.preventDefault();
          controls[(next + controls.length) % controls.length]?.focus();
        }}
      >
        <Field orientation="horizontal" className="w-fit min-w-0 max-w-full gap-2 pe-2">
          <Checkbox
            id={id}
            aria-controls={listId}
            checked={filter === 'adoptions'}
            disabled={busy}
            tabIndex={tabStop === 'adoptions' ? 0 : -1}
            onFocus={() => setTabStop('adoptions')}
            onCheckedChange={(checked) => onChange(checked ? 'adoptions' : 'all')}
          />
          <FieldLabel className="min-h-11 min-w-0 whitespace-normal" htmlFor={id}>
            {m.changes_adoptions_only({}, o)}
          </FieldLabel>
        </Field>
        {options.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            variant={filter === value ? 'secondary' : 'outline'}
            className={`${actionClassName} shrink px-3 aria-pressed:underline aria-pressed:underline-offset-4`}
            aria-controls={listId}
            aria-pressed={filter === value}
            disabled={busy}
            tabIndex={tabStop === value ? 0 : -1}
            onFocus={() => setTabStop(value)}
            onClick={() => onChange(filter === value ? 'all' : value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        <span id={`${id}-scope`} aria-live="polite" aria-atomic="true" className="tabular-nums">
          {m.wikitimeline_scope({ shown: number.format(shown), loaded: number.format(loaded) }, o)}
        </span>
        {filter !== 'all' && (
          <Button
            type="button"
            variant="link"
            disabled={busy}
            className={`${actionClassName} px-0`}
            onClick={(event) => {
              if (event.detail === 0) {
                toolbar.current?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]')?.focus();
              }
              onChange('all');
            }}
          >
            {m.wikitimeline_reset({}, o)}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Shared subject frame and controls; no historical payload, actor or raw identifier is rendered. */
export function SubjectChangesPage({
  state,
  exact,
  currentPageHasAdoptions,
  onFilterChange,
  locale,
  currentHref,
  onMore,
  onSelect,
  onRetry,
  onDetailRetry,
  onReviewCandidate,
  onCorrectCurrent,
  returnUnavailable,
  historyTruncated,
  onStartOver,
  rootRef,
  focusResult,
  relationSelection,
}: Props) {
  const [filter, setFilter] = useState<EventFilter>('all');
  const explanationHeadingId = useId();
  const listId = useId();
  const o = { locale: locale as never };
  const busy = !!state.loading;
  const page = state.page;
  const activeFilter = relationSelection ? 'all' : filter;
  const adoptionsOnly = activeFilter === 'adoptions' && !!page?.revisions.length;
  const revisions = matchingRows(page?.revisions ?? [], activeFilter);
  const showSelection =
    state.selected !== undefined &&
    (exact
      ? page?.id === exact.id && state.selected === exact.revision
      : revisions.some((row) => row.revision === state.selected));
  const selected = showSelection ? state.selected : undefined;
  const detailState = showSelection ? state.detail : undefined;
  const detail =
    detailState?.kind === 'ready' && detailState.detail.id === page?.id && detailState.detail.revision === selected
      ? detailState.detail
      : undefined;
  const permalink = !exact && page && detail ? subjectRevisionHref(page, locale, detail) : undefined;
  const reading =
    detail?.summary.kind === 'candidate' || detail?.summary.kind === 'decision' ? detail.summary.reading : undefined;
  const emptyAdoptionPage = adoptionsOnly && (currentPageHasAdoptions === false || revisions.length === 0);
  const adoptionHistoryEnded = adoptionsOnly && page?.next === null;
  const adoptionStatus = (emptyAdoptionPage || adoptionHistoryEnded) && (
    <>
      {emptyAdoptionPage && <span className="block">{m.changes_adoptions_empty_page({}, o)}</span>}
      {adoptionHistoryEnded && <span className="block">{m.changes_adoptions_end({}, o)}</span>}
    </>
  );
  const batch = focusResult?.kind === 'batch' ? focusResult : undefined;
  const batchRows = matchingRows(batch?.rows ?? [], activeFilter);
  const batchRevision = batchRows[0]?.revision;
  const batchInList = batchRevision !== undefined && revisions.some((row) => row.revision === batchRevision);
  const batchLabel =
    activeFilter === 'proposals'
      ? m.wikitimeline_proposals({}, o)
      : activeFilter === 'reviews'
        ? m.wikitimeline_reviews({}, o)
        : m.changes_revisions({}, o);
  const batchBoundary = batch && (
    <p
      tabIndex={-1}
      data-changes-focus="batch"
      className="scroll-mt-24 py-2 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      {adoptionStatus ||
        (batch.next === null ? m.subject_relation_completed_end : m.subject_relation_completed_more)(
          {
            label: batchLabel,
            count: String(batchRows.length),
          },
          o,
        )}
    </p>
  );
  if (relationSelection)
    return (
      <section ref={rootRef} aria-busy={busy}>
        <RelationHistorySelectionView
          selection={relationSelection}
          locale={locale}
          returned={page?.revisions.length ?? 0}
          {...(page ? { revisions: page.revisions } : {})}
          next={busy || state.failure ? null : page?.next}
          onMoreHistory={(_, event) => onMore?.(event)}
          revisionLabel={(row) => (
            <>
              {m.changes_revision({ revision: String(row.revision) }, o)} · {revisionKind(row.kind, locale)}
            </>
          )}
        >
          {busy && <p role="status">{m.changes_loading({}, o)}</p>}
          {state.failure && (
            <div className="space-y-3" tabIndex={-1} data-changes-focus="failure">
              <Failure failure={state.failure} locale={locale} />
              {state.failure.kind !== 'missing' && onRetry && (
                <Button variant="outline" className={actionClassName} disabled={busy} onClick={onRetry}>
                  {m.changes_retry({}, o)}
                </Button>
              )}
            </div>
          )}
          {page && !busy && !state.failure && !page.revisions.length && (
            <p className="text-muted-foreground">
              {page.next === null ? m.changes_empty({}, o) : m.changes_empty_page({}, o)}
            </p>
          )}
          {batchBoundary}
        </RelationHistorySelectionView>
      </section>
    );
  // A single live explanation follows its trigger, even on a phone or a long continuation.
  const explanation = (
    <section
      id={`${explanationHeadingId}-panel`}
      aria-labelledby={explanationHeadingId}
      className="min-w-0 md:col-start-2"
    >
      <ContentItemFrame
        as="div"
        className={
          selected === undefined
            ? 'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm'
            : 'min-w-0 space-y-4 py-3 md:py-1'
        }
      >
        <ContentItemHeading
          level={2}
          id={explanationHeadingId}
          tabIndex={-1}
          data-changes-focus="detail"
          className={`scroll-mt-24 font-semibold focus-visible:outline-2 focus-visible:outline-ring ${selected === undefined ? 'text-sm' : 'text-lg'}`}
        >
          {selected !== undefined
            ? m.changes_revision({ revision: String(selected) }, o)
            : m.changes_explanation({}, o)}
        </ContentItemHeading>
        {selected === undefined && <p className="text-muted-foreground">{m.changes_choose({}, o)}</p>}
        {showSelection && state.loading === 'detail' && <p role="status">{m.changes_detail_loading({}, o)}</p>}
        {detailState && detailState.kind !== 'ready' && (
          <div className="space-y-3" tabIndex={-1} data-changes-focus="detail-failure">
            <Failure failure={detailState} locale={locale} />
            {onDetailRetry && (
              <Button variant="outline" className={actionClassName} disabled={busy} onClick={onDetailRetry}>
                {m.changes_retry_detail({}, o)}
              </Button>
            )}
          </div>
        )}
        {detail && !reading && <p className="text-sm text-muted-foreground">{m.changes_current_notice({}, o)}</p>}
        {detail && (
          <ChangeExplanation
            detail={detail}
            revision={detail.revision}
            locale={locale}
            pageHref={exact ? undefined : page?.href}
            onReviewCandidate={onReviewCandidate}
            currentOperations={state.currentOperations ?? detailState?.currentOperations}
            onCorrectCurrent={onCorrectCurrent}
          />
        )}
      </ContentItemFrame>
    </section>
  );
  return (
    <article
      ref={rootRef}
      data-slot="subject-changes"
      className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-5 [overflow-wrap:anywhere]"
      aria-busy={busy}
    >
      {page && (
        <SubjectFrame
          frame={{ id: page.id, title: page.title, type: '', summary: null }}
          locale={locale}
          unlabelled={m.subject_value_unlabelled({}, o)}
          typeLabel={page.typeLabel.text}
          tabs={[]}
          tabLabels={viewTabLabels()}
          view="details"
          navigation={
            <nav
              aria-label={m.changes_title({}, o)}
              className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 text-sm"
            >
              <a className={currentLinkClassName} href={page.href}>
                {m.changes_current({}, o)}
              </a>
              {exact && (
                <a className={currentLinkClassName} href={`${page.href}/changes`}>
                  {m.changes_return_to_changes({}, o)}
                </a>
              )}
            </nav>
          }
        />
      )}
      <header className="space-y-2">
        <ViewHeading
          label={exact ? m.changes_explanation({}, o) : m.changes_title({}, o)}
          headingClassName="font-sans"
        />
        {!exact && <p className="max-w-prose text-sm text-muted-foreground">{m.wikitimeline_intro({}, o)}</p>}
      </header>
      {!page && currentHref && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 text-sm text-primary">
          <a className={currentLinkClassName} href={currentHref}>
            {m.changes_current({}, o)}
          </a>
          {exact && state.failure && (
            <a className={currentLinkClassName} href="./changes">
              {m.changes_return_to_changes({}, o)}
            </a>
          )}
        </div>
      )}
      {state.loading === 'list' && <p role="status">{m.changes_loading({}, o)}</p>}
      {historyTruncated && <p role="status">{m.changes_history_truncated({}, o)}</p>}
      {returnUnavailable && (
        <div className="space-y-2" role="status">
          <p>{m.changes_return_unavailable({}, o)}</p>
          {onStartOver && (
            <Button
              variant="outline"
              className={actionClassName}
              disabled={busy}
              onClick={() => {
                setFilter('all');
                onStartOver();
              }}
            >
              {m.changes_start_over({}, o)}
            </Button>
          )}
        </div>
      )}
      {state.failure && (
        <div className="space-y-3" tabIndex={-1} data-changes-focus="failure">
          <Failure failure={state.failure} locale={locale} />
          {state.failure.kind !== 'missing' && onRetry && (
            <Button variant="outline" className={actionClassName} disabled={busy} onClick={onRetry}>
              {m.changes_retry({}, o)}
            </Button>
          )}
        </div>
      )}
      {page && exact && showSelection && explanation}
      {page && !exact && (
        <div className="min-w-0">
          <section className="min-w-0 space-y-3" aria-label={m.changes_revisions({}, o)}>
            <ContentItemHeading level={2} className="text-xl font-semibold">
              {m.changes_revisions({}, o)}
            </ContentItemHeading>
            {page.revisions.length > 0 && (
              <RevisionFilters
                filter={activeFilter}
                onChange={(next) => {
                  setFilter(next);
                  onFilterChange?.();
                }}
                busy={busy}
                locale={locale}
                listId={listId}
                shown={revisions.length}
                loaded={page.revisions.length}
              />
            )}
            {!!revisions.length && selected === undefined && explanation}
            {!page.revisions.length && (
              <p className="text-muted-foreground">
                {page.next === null ? m.changes_empty({}, o) : m.changes_empty_page({}, o)}
              </p>
            )}
            {page.revisions.length > 0 && !revisions.length && !adoptionsOnly && (
              <p role="status" className="text-sm text-muted-foreground">
                {m.wikitimeline_empty({}, o)}
              </p>
            )}
            {!batch && adoptionStatus && (
              <p role="status" className="text-sm text-muted-foreground">
                {adoptionStatus}
              </p>
            )}
            <ol id={listId} className="min-w-0 divide-y divide-border border-y border-border empty:border-0">
              {revisions.map((row) => (
                <li key={row.revision}>
                  {batchRevision === row.revision && batchBoundary}
                  <div className="grid min-w-0 items-start gap-x-6 py-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <Button
                      variant={selected === row.revision ? 'secondary' : 'ghost'}
                      className={`${actionClassName} w-full justify-start py-2 text-start ${selected === row.revision ? '' : 'md:col-span-2'}`}
                      aria-controls={selected === row.revision ? `${explanationHeadingId}-panel` : undefined}
                      aria-pressed={selected === row.revision}
                      disabled={busy || !onSelect}
                      onClick={(event) => onSelect?.(row.revision, event)}
                    >
                      <span className="flex w-full min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
                        <span className="min-w-0 basis-32 font-normal text-muted-foreground tabular-nums">
                          {m.changes_revision({ revision: String(row.revision) }, o)}
                        </span>
                        <span className="min-w-0 text-sm font-medium">{revisionKind(row.kind, locale)}</span>
                      </span>
                    </Button>
                    {selected === row.revision && (
                      <div className="min-w-0">
                        {explanation}
                        {permalink && (
                          <a href={permalink} className={`${currentLinkClassName} gap-2 text-sm text-primary`}>
                            <Link2 aria-hidden="true" className="size-4 shrink-0" />
                            {m.rwhistref_link({ revision: String(row.revision) }, o)}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {batch && !batchInList && batchBoundary}
            {page.next !== null && onMore && (
              <Button variant="outline" className={actionClassName} disabled={busy} onClick={onMore}>
                {m.changes_more({}, o)}
              </Button>
            )}
            {state.loading === 'more' && <p role="status">{m.changes_loading({}, o)}</p>}
          </section>
        </div>
      )}
    </article>
  );
}

/** Each admitted visit owns its private list, selected explanation and native continuation. */
export function SubjectChanges(props: {
  locale: string;
  transport: ChangesTransport;
  currentHref?: string;
  exact?: SubjectRevisionAddress;
  lease?: CandidateSessionLease;
  initialReturn?: SubjectChangesReturn;
  relationSelection?: RelationHistorySelection;
}) {
  const work = useCatalogueLifetime(
    JSON.stringify([props.locale, props.currentHref, props.exact?.id, props.exact?.revision]),
  );
  return <SubjectChangesReader key={work.generation} {...props} work={work} />;
}

function SubjectChangesReader({
  locale,
  transport,
  currentHref,
  exact,
  lease,
  initialReturn,
  relationSelection,
  work,
}: {
  locale: string;
  transport: ChangesTransport;
  currentHref?: string;
  exact?: SubjectRevisionAddress;
  lease?: CandidateSessionLease;
  initialReturn?: SubjectChangesReturn;
  relationSelection?: RelationHistorySelection;
  work: ReturnType<typeof useCatalogueLifetime>;
}) {
  const [state, dispatch] = useReducer(changesState, { loading: 'list' });
  const [focusResult, setFocusResult] = useState<FocusResult>();
  const [currentPageHasAdoptions, setCurrentPageHasAdoptions] = useState<boolean>();
  const focusRoot = useRef<HTMLElement>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  const session = useRef<string | undefined>(undefined);
  const running = useRef<number | null>(null);
  const sequence = useRef(0);
  const mounted = useRef(false);
  // A callback refresh is not a new admitted Subject/locale address.
  const currentTransport = useRef(transport);
  currentTransport.current = transport;
  const retryCursor = useRef<string | undefined>(undefined);
  const historyRef = useRef<ChangePageHistory>(initialReturn?.history ?? firstChangePage());
  const [historyTruncated, setHistoryTruncated] = useState(historyRef.current.truncated);
  const [returnUnavailable, setReturnUnavailable] = useState(false);
  const revisionAddresses = useRef(new Map<number, string | undefined>());
  const latest = useRef(state);
  latest.current = state;
  const active = () => mounted.current && work.active();
  useLayoutEffect(() => {
    if (!focusResult) return;
    const intent = focusIntent.current;
    if (!intent) return;
    const document = intent.opener.ownerDocument;
    const held = document.activeElement === intent.opener || document.activeElement === document.body;
    // Consume before focusing: a later successful read cannot revive this handoff.
    intent.cancel();
    if (!active() || !held) return;
    const kind =
      focusResult.kind === 'detail'
        ? !state.page
          ? 'failure'
          : state.detail && state.detail.kind !== 'ready'
            ? 'detail-failure'
            : 'detail'
        : focusResult.kind;
    const boundary = focusRoot.current?.querySelector<HTMLElement>(`[data-changes-focus="${kind}"]`);
    (boundary?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? boundary)?.focus();
  }, [focusResult]);
  useLayoutEffect(() => () => focusIntent.current?.cancel(), []);
  function begin(event?: ChangeAction) {
    if (!active() || running.current !== null) return;
    focusIntent.current?.cancel();
    const opener = event?.currentTarget;
    const document = opener?.ownerDocument;
    if (event?.detail === 0 && opener?.isConnected && document?.activeElement === opener) {
      const cancel = () => {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        document.defaultView?.removeEventListener('blur', cancel);
        if (focusIntent.current?.cancel === cancel) focusIntent.current = null;
      };
      const moved = (event: FocusEvent) => {
        if (event.target !== opener) cancel();
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') cancel();
      };
      focusIntent.current = { opener, cancel };
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', tabbed, true);
      document.defaultView?.addEventListener('blur', cancel);
    }
    const operation = ++sequence.current;
    running.current = operation;
    setFocusResult(undefined);
    return {
      current: () => active() && running.current === operation,
      finish: () => {
        if (running.current === operation) running.current = null;
      },
    };
  }
  useEffect(() => {
    mounted.current = true;
    if (initialReturn && !exact) void restore(initialReturn);
    else void load();
    return () => {
      mounted.current = false;
      running.current = null;
    };
  }, [work]);
  async function load(cursor?: string, explicit = cursor !== undefined, event?: ChangeAction) {
    // A continuation belongs only to the page that supplied it, including retries.
    if (cursor !== undefined && cursor !== latest.current.page?.next) return;
    const operation = begin(event);
    if (!operation) return;
    retryCursor.current = cursor;
    const previous = new Set(latest.current.page?.revisions.map((row) => row.revision));
    dispatch({ type: 'list-start', more: cursor !== undefined });
    const finish = (result: Parameters<typeof changesState>[1] & { type: 'list' }) => {
      dispatch(result);
      const page =
        result.result.kind === 'ready' && (!latest.current.page || result.result.page.id === latest.current.page.id)
          ? result.result.page
          : undefined;
      if (page) setCurrentPageHasAdoptions(page.revisions.some(isAdoption));
      if (!explicit) return;
      if (!page) {
        setFocusResult({ kind: 'failure' });
        return;
      }
      const rows = [...new Map(page.revisions.map((row) => [row.revision, row])).values()].filter(
        (row) => !previous.has(row.revision),
      );
      setFocusResult({ kind: 'batch', rows, next: page.next });
    };
    try {
      if (exact) performance.mark('w2-list-start');
      const result = await currentTransport.current.list(cursor, session.current);
      if (exact) performance.mark('w2-list-end');
      if (!operation.current()) return;
      if (exact && result.kind === 'ready') {
        // A linked revision can predate this window. Never follow private cursors to locate it.
        if (!subjectRevisionHref(result.page, locale, exact)) {
          finish({ type: 'list', result: { kind: 'invalid' }, more: false });
          return;
        }
        session.current = result.session;
        dispatch({ type: 'list', result, more: false });
        await readDetail(exact.revision, operation, explicit);
        return;
      }
      if (result.kind === 'ready') {
        session.current = result.session ?? session.current;
        if (cursor === undefined && !explicit) {
          historyRef.current = firstChangePage();
          revisionAddresses.current.clear();
          setHistoryTruncated(false);
        } else if (cursor !== undefined) {
          historyRef.current = appendChangePage(historyRef.current, cursor);
          setHistoryTruncated(historyRef.current.truncated);
        }
        const retainedAddresses = new Set(historyRef.current.addresses);
        for (const [revision, address] of revisionAddresses.current)
          if (!retainedAddresses.has(address)) revisionAddresses.current.delete(revision);
        for (const row of result.page.revisions) revisionAddresses.current.set(row.revision, cursor);
        while (revisionAddresses.current.size > 100)
          revisionAddresses.current.delete(revisionAddresses.current.keys().next().value!);
      }
      finish({ type: 'list', result, more: cursor !== undefined });
    } catch {
      if (operation.current()) finish({ type: 'list', result: { kind: 'unavailable' }, more: cursor !== undefined });
    } finally {
      operation.finish();
    }
  }
  async function select(revision: number, event?: ChangeAction) {
    const page = latest.current.page;
    if (!page) return;
    if (exact) {
      if (page.id !== exact.id || revision !== exact.revision) return;
    } else if (!page.revisions.some((row) => row.revision === revision)) return;
    const operation = begin(event);
    if (!operation) return;
    try {
      await readDetail(revision, operation, true);
    } finally {
      operation.finish();
    }
  }
  async function readDetail(revision: number, operation: { current: () => boolean }, explicit: boolean) {
    dispatch({ type: 'detail-start', revision });
    try {
      if (exact) performance.mark('w2-detail-start');
      const result = await currentTransport.current.detail(revision, session.current);
      if (exact) performance.mark('w2-detail-end');
      if (!operation.current()) return;
      if (result.kind === 'ready') session.current = result.session ?? session.current;
      dispatch({ type: 'detail', result });
    } catch {
      if (!operation.current()) return;
      dispatch({ type: 'detail', result: { kind: 'unavailable' } });
    }
    if (explicit) setFocusResult({ kind: 'detail' });
  }
  async function restore(visit: SubjectChangesReturn) {
    const operation = begin();
    if (!operation) return;
    const history = visit.history;
    let found = false;
    let cursor: string | undefined;
    try {
      if (!visit.lease.current() || visit.subject !== visit.id || visit.revision < 1)
        throw new Error('Expired history visit');
      historyRef.current = firstChangePage();
      revisionAddresses.current.clear();
      for (let index = 0; index < history.addresses.length; index++) {
        if (index > 0 && cursor === undefined) throw new Error('History frontier ended');
        dispatch({ type: 'list-start', more: index > 0 });
        const result = await currentTransport.current.list(cursor, session.current);
        if (!operation.current() || !visit.lease.current()) return;
        if (result.kind !== 'ready' || result.page.id !== visit.subject) throw new Error('History page unavailable');
        session.current = result.session ?? session.current;
        if (index > 0) historyRef.current = appendChangePage(historyRef.current, cursor!);
        setHistoryTruncated(historyRef.current.truncated || history.truncated);
        for (const row of result.page.revisions) {
          revisionAddresses.current.set(row.revision, cursor);
          if (row.revision === visit.revision) found = true;
        }
        setCurrentPageHasAdoptions(result.page.revisions.some(isAdoption));
        dispatch({ type: 'list', result, more: index > 0 });
        cursor = result.page.next ?? undefined;
      }
      setReturnUnavailable(!found);
      dispatch({ type: 'detail-start', revision: visit.revision });
      if (found) {
        const result = await currentTransport.current.detail(visit.revision, session.current);
        if (!operation.current() || !visit.lease.current()) return;
        if (result.kind === 'ready') session.current = result.session ?? session.current;
        dispatch({ type: 'detail', result });
        setReturnUnavailable(result.kind !== 'ready');
      } else {
        dispatch({ type: 'detail', result: { kind: 'unavailable' } });
      }
      setFocusResult({ kind: 'detail' });
    } catch {
      if (operation.current()) {
        setReturnUnavailable(true);
        dispatch({ type: 'detail-start', revision: visit.revision });
        dispatch({ type: 'detail', result: { kind: 'unavailable' } });
        setFocusResult({ kind: 'detail' });
      }
    } finally {
      operation.finish();
    }
  }
  function startOver() {
    if (!active()) return;
    setReturnUnavailable(false);
    historyRef.current = firstChangePage();
    setHistoryTruncated(false);
    revisionAddresses.current.clear();
    void load(undefined, false);
  }
  function reviewCandidate(address: CurrentCandidateAddress, href: string, revision: number) {
    const page = latest.current.page;
    if (
      !lease ||
      !lease.current() ||
      !active() ||
      !page ||
      latest.current.selected !== revision ||
      !revisionAddresses.current.has(revision)
    )
      return false;
    const cursor = revisionAddresses.current.get(revision);
    if (!historyRef.current.addresses.includes(cursor)) return false;
    return saveSubjectChangesReturn({
      id: page.id,
      subject: page.id,
      href,
      locale,
      history: { addresses: [...historyRef.current.addresses], truncated: historyRef.current.truncated },
      revision,
      address,
      lease,
    });
  }
  function correctCurrent(address: CurrentCorrectionAddress, href: string, revision: number) {
    const page = latest.current.page;
    if (
      !lease ||
      !lease.current() ||
      !active() ||
      !page ||
      latest.current.selected !== revision ||
      !revisionAddresses.current.has(revision)
    )
      return false;
    const cursor = revisionAddresses.current.get(revision);
    if (!historyRef.current.addresses.includes(cursor)) return false;
    return saveSubjectChangesReturn({
      id: page.id,
      subject: page.id,
      href,
      locale,
      history: { addresses: [...historyRef.current.addresses], truncated: historyRef.current.truncated },
      revision,
      address,
      lease,
    });
  }
  return (
    <SubjectChangesPage
      rootRef={focusRoot}
      focusResult={focusResult}
      onFilterChange={() => setFocusResult(undefined)}
      state={state}
      {...(exact ? { exact } : {})}
      currentPageHasAdoptions={currentPageHasAdoptions}
      locale={locale}
      historyTruncated={historyTruncated}
      returnUnavailable={returnUnavailable}
      onStartOver={startOver}
      {...(lease ? { onReviewCandidate: reviewCandidate } : {})}
      {...(lease ? { onCorrectCurrent: correctCurrent } : {})}
      {...(currentHref ? { currentHref } : {})}
      {...(relationSelection ? { relationSelection } : {})}
      onMore={(event) => {
        const cursor = state.page?.next;
        if (cursor !== null && cursor !== undefined && cursor === latest.current.page?.next)
          void load(cursor, true, event);
      }}
      onRetry={(event) => {
        if (state !== latest.current) return;
        const cursor = retryCursor.current;
        void load(cursor !== undefined && cursor === state.page?.next ? cursor : undefined, true, event);
      }}
      onSelect={(revision, event) => {
        void select(revision, event);
      }}
      onDetailRetry={(event) => {
        if (state.selected !== undefined && state === latest.current) void select(state.selected, event);
      }}
    />
  );
}
