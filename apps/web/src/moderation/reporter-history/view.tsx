import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { viewerExposureLifetime, viewerExposureQuery } from '../../kernel/viewer-exposure';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { ruleReferences } from '../cited-rule';
import {
  createReporterHistoryJourney,
  type ReporterHistoryNavigation,
  type ReporterHistoryReader,
  type ReporterHistoryState,
  type ReporterHistoryVisit,
} from './journey';
import type { ReporterHistoryEntry, ReporterHistoryPage as HistoryPage, ReporterHistoryQuery } from './model';
import { openReportedChapter } from './chapter';
import { isManuscriptOpeningHref } from './manuscript';
import { reporterHistoryStatusHref } from './navigation';
import type { ReporterHistoryFocus } from './focus';
import { ModerationReference } from '../presentation';
import { ReportMarker, ReportTime, reportTargetKind, submittedReason } from '../../report/submission';
import { browserObservation, sessionQueryKey } from '../../reader/lifetime/index';

const idleSubscribe = () => () => {};
const browserReady = () => true;
const serverReady = () => false;
const readCurrent: ReporterHistoryReader = async (query) =>
  (await import('./server')).readReporterHistory({ data: query });

type Access = { state: 'loading' | 'denied' | 'unavailable' | 'ready'; identity: string };

// A replacement account must start with its own inventory, without an earlier cursor or selection.
function openOwnHistory() {
  window.location.assign(localizeHref('/moderation/reports'));
}

function useReporterHistoryAccess(): Access {
  const cache = useQueryClient();
  const session = useSession();
  const hydrated = useSyncExternalStore(idleSubscribe, browserReady, serverReady);
  const lifetime = viewerExposureLifetime(cache);
  const admission = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const observation = admission.state === 'signed-in' ? admission.observation : undefined;
  const exposure = useQuery(
    { ...viewerExposureQuery(observation), enabled: hydrated && observation !== undefined },
    cache,
  );
  const identity = useMemo(
    () => crypto.randomUUID(),
    [
      cache,
      session.state,
      session.state === 'signed-in' ? session.subject : null,
      observation?.id,
      exposure.status,
      exposure.dataUpdatedAt,
      exposure.data,
    ],
  );

  const sessionStatus = cache.getQueryState(sessionQueryKey)?.status;
  if (session.state === 'unavailable' || sessionStatus === 'error') return { state: 'unavailable', identity };
  if (!hydrated || session.state === 'unknown') return { state: 'loading', identity };
  if (session.state !== 'signed-in') return { state: 'denied', identity };
  if (exposure.status === 'error') return { state: 'unavailable', identity };
  if (exposure.status !== 'success' || !observation) return { state: 'loading', identity };
  const currentSession = observation.subject === session.subject && exposure.data?.subject === session.subject;
  return { state: currentSession ? 'ready' : 'denied', identity };
}

export function ReporterHistoryCurrent(props: {
  initial: ReporterHistoryVisit;
  navigation?: ReporterHistoryNavigation;
  read?: ReporterHistoryReader;
  focus?: ReporterHistoryFocus;
  returnId?: string | undefined;
}) {
  const access = useReporterHistoryAccess();
  const locale = getLocale();
  const visitKey = useMemo(
    () => crypto.randomUUID(),
    [props.initial.generation, props.navigation, props.read, access.identity, locale],
  );
  const active = useRef<{ key: string; retire?: () => void }>({ key: visitKey });
  const registerRetire = useMemo(
    () => (key: string, retire: () => void) => {
      if (active.current.key === key) active.current.retire = retire;
    },
    [],
  );
  if (active.current.key !== visitKey) {
    active.current.retire?.();
    active.current = { key: visitKey };
  }
  if (access.state !== 'ready') {
    active.current.retire?.();
    delete active.current.retire;
    return <ReporterHistoryPage result={{ state: access.state }} query={{}} onRetry={openOwnHistory} />;
  }
  return (
    <ReporterHistoryVisit
      key={visitKey}
      visitKey={visitKey}
      initial={props.initial}
      returnId={props.returnId}
      {...(props.navigation ? { navigation: props.navigation } : {})}
      read={props.read ?? readCurrent}
      {...(props.focus ? { focus: props.focus } : {})}
      registerRetire={registerRetire}
    />
  );
}

type ChapterProgress = { entry: ReporterHistoryEntry; state: 'pending' | 'failed' };
const ChapterContext = createContext<{
  progress: ChapterProgress | null;
  open: (entry: ReporterHistoryEntry) => Promise<void>;
} | null>(null);

function useChapterAction(journey: ReturnType<typeof createReporterHistoryJourney>, result: ReporterHistoryState) {
  const cache = useQueryClient();
  const attempt = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<ChapterProgress | null>(null);
  useLayoutEffect(() => {
    setProgress(null);
    return () => {
      attempt.current?.abort();
      attempt.current = null;
    };
  }, [journey, result]);

  async function open(entry: ReporterHistoryEntry) {
    if (attempt.current || result.state !== 'loaded' || !result.page.entries.includes(entry)) return;
    const reader = browserObservation(cache).getSnapshot();
    if (reader.state !== 'signed-in') return;
    const controller = new AbortController();
    const { signal } = controller;
    const current = () => {
      const next = browserObservation(cache).getSnapshot();
      return (
        !signal.aborted &&
        next.state === 'signed-in' &&
        next.observation === reader.observation &&
        journey.isCurrent() &&
        journey.snapshot() === result
      );
    };
    if (!current()) return;
    attempt.current = controller;
    setProgress({ entry, state: 'pending' });
    let opened = false;
    try {
      opened = await openReportedChapter(entry, {
        locale: getLocale(),
        subject: reader.observation.subject,
        current,
        read: (data) =>
          readWithin(
            async (deadline) => {
              const { readHostedBookVisit } = await import('../../books/reader/native-visit');
              deadline.throwIfAborted();
              if (!current()) throw new Error('Report visit changed');
              return readHostedBookVisit({ data, signal: deadline });
            },
            signal,
            10_000,
          ),
        navigate: (href) => window.location.assign(href),
      });
    } catch {
      // Transport failure keeps the reporter on this page with the same retry action.
    } finally {
      if (current()) setProgress(opened ? null : { entry, state: 'failed' });
      if (attempt.current === controller) attempt.current = null;
    }
  }

  return {
    progress,
    open,
    cancel: () => {
      attempt.current?.abort();
      attempt.current = null;
      setProgress(null);
    },
  };
}

function ReporterHistoryVisit({
  visitKey,
  initial,
  navigation,
  read,
  registerRetire,
  returnId,
  focus,
}: {
  visitKey: string;
  initial: ReporterHistoryVisit;
  navigation?: ReporterHistoryNavigation;
  read: ReporterHistoryReader;
  focus?: ReporterHistoryFocus;
  returnId?: string | undefined;
  registerRetire: (key: string, retire: () => void) => void;
}) {
  const cache = useQueryClient();
  const [original] = useState({ cache, initial, navigation, read });
  const journey = useMemo(
    () => createReporterHistoryJourney(original.cache, original.initial, original.read, getLocale, original.navigation),
    [original],
  );
  if (
    cache !== original.cache ||
    navigation !== original.navigation ||
    read !== original.read ||
    initial.generation !== original.initial.generation
  )
    journey.retire();
  useLayoutEffect(() => {
    registerRetire(visitKey, journey.retire);
    return () => journey.retire();
  }, [journey, registerRetire, visitKey]);
  const result = useSyncExternalStore(journey.subscribe, journey.snapshot, journey.serverSnapshot);
  const chapter = useChapterAction(journey, result);
  const boundary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (result.state !== 'loading' && result.state !== 'retired' && boundary.current)
      focus?.arrive(boundary.current, journey.operands(), journey.isConnected, returnId);
  }, [focus, journey, result, returnId]);
  return (
    <div
      ref={boundary}
      onClickCapture={(event) => {
        const source = (event.target as Element).closest<HTMLElement>(
          'button:not([data-reporter-chapter]), a[data-reporter-status]',
        );
        if (source && event.detail === 0 && journey.isConnected()) {
          const observation = browserObservation(cache).getSnapshot();
          focus?.activate(source, () => {
            const next = browserObservation(cache).getSnapshot();
            return (
              getLocale() === initial.locale &&
              observation.state === 'signed-in' &&
              next.state === 'signed-in' &&
              next.observation === observation.observation
            );
          });
        }
        if ((event.target as Element).closest('a')) {
          if (!journey.isCurrent()) event.preventDefault();
          else if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) chapter.cancel();
        }
      }}
    >
      <ChapterContext.Provider value={chapter}>
        <ReporterHistoryPage
          result={result}
          query={journey.operands()}
          {...(navigation?.openStatus ? { onOpenStatus: journey.openStatus } : {})}
          onRefresh={() => journey.refresh()}
          onRetry={result.state === 'retired' ? openOwnHistory : journey.retry}
          onContinue={() => journey.next()}
          {...(journey.hasPrevious() ? { onPrevious: journey.previous } : {})}
          {...(journey.operands().cursor !== undefined ? { onFirst: journey.first } : {})}
          returnId={returnId}
          onRestart={() => journey.restart()}
        />
      </ChapterContext.Provider>
    </div>
  );
}

type Retry = () => void | Promise<void>;

const historyControl = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';

export function ReporterHistoryPage({
  result,
  query,
  onRetry = () => undefined,
  onContinue = () => undefined,
  returnId,
  onRestart = () => undefined,
  onRefresh,
  onPrevious,
  onFirst,
  onOpenStatus,
}: {
  result: ReporterHistoryState;
  query: ReporterHistoryQuery;
  onRetry?: Retry;
  onContinue?: Retry;
  returnId?: string | undefined;
  onRestart?: Retry;
  onRefresh?: Retry;
  onPrevious?: Retry;
  onFirst?: Retry;
  onOpenStatus?: (reportId: string, cursor?: string) => Promise<void>;
}) {
  return (
    <section
      className="mx-auto w-full min-w-0 max-w-4xl wrap-anywhere py-4 sm:py-8"
      aria-labelledby="reporter-history-heading"
      aria-busy={result.state === 'loading'}
    >
      <div className="space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <h1
            id="reporter-history-heading"
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-3xl"
          >
            {m.reporter_history_heading()}
          </h1>
          {onRefresh && result.state === 'loaded' ? (
            <Button type="button" variant="outline" className={historyControl} onClick={() => void onRefresh()}>
              {m.reporter_status_refresh()}
            </Button>
          ) : null}
        </header>
        {result.state === 'loading' ? (
          <p role="status" className="py-4 leading-7 text-muted-foreground">
            {m.reporter_history_loading()}
          </p>
        ) : null}
        {result.state === 'denied' ? <HistoryFailure message={m.reporter_history_denied()} retry={onRetry} /> : null}
        {result.state === 'unavailable' ? (
          <HistoryFailure
            message={
              query.cursor !== undefined
                ? m.reporter_history_continuation_unavailable()
                : m.reporter_history_unavailable()
            }
            retry={onRetry}
          />
        ) : null}
        {result.state === 'expired' ? (
          <div role="alert" className="space-y-3 border-s-2 border-border ps-4">
            <p className="leading-7">{m.reporter_history_expired()}</p>
            <Button type="button" variant="outline" className={historyControl} onClick={() => void onRestart()}>
              {m.reporter_history_restart()}
            </Button>
          </div>
        ) : null}
        {result.state === 'retired' ? <HistoryFailure message={m.reporter_history_denied()} retry={onRetry} /> : null}
        {result.state === 'loaded' && result.page.state === 'ready' && (onPrevious || onFirst) ? (
          <nav aria-label={m.reporter_history_heading()} className="flex flex-wrap gap-3">
            {onPrevious ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={historyControl}
                onClick={() => void onPrevious()}
              >
                {m.library_collections_previous()}
              </Button>
            ) : null}
            {onFirst ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={historyControl}
                onClick={() => void onFirst()}
              >
                {m.library_collections_first_page()}
              </Button>
            ) : null}
          </nav>
        ) : null}
        {result.state === 'loaded' ? (
          <ReporterHistoryResults
            page={result.page}
            query={query}
            returnId={returnId}
            onContinue={onContinue}
            {...(onOpenStatus ? { onOpenStatus } : {})}
          />
        ) : null}
      </div>
    </section>
  );
}

function HistoryFailure({ message, retry }: { message: string; retry: Retry }) {
  return (
    <div role="alert" className="space-y-3 border-s-2 border-border ps-4">
      <p className="leading-7">{message}</p>
      <Button type="button" variant="outline" className={historyControl} onClick={() => void retry()}>
        {m.reporter_history_retry()}
      </Button>
    </div>
  );
}

function outcomeLabel(entry: ReporterHistoryEntry): string {
  if (entry.outcome === null) return m.reporter_status_pending();
  if (entry.outcome === 'withdrawn') return m.reporter_status_withdrawn();
  return entry.outcome === 'actioned' ? m.moderation_actioned() : m.moderation_dismissed();
}

function ReporterHistoryResults({
  page,
  query,
  returnId,
  onContinue,
  onOpenStatus,
}: {
  page: HistoryPage;
  query: ReporterHistoryQuery;
  returnId?: string | undefined;
  onOpenStatus?: (reportId: string, cursor?: string) => Promise<void>;
  onContinue: Retry;
}) {
  const selectedUnavailable =
    page.state === 'ready' &&
    (returnId
      ? !page.entries.some((entry) => entry.id === returnId)
      : query.reportId !== undefined && page.selectedReportId !== query.reportId);
  return (
    <div className="min-w-0 space-y-3">
      {page.state === 'ready' && page.entries.length > 0 ? (
        <p role="status" className="sr-only">
          {m.reporter_history_ready()}
        </p>
      ) : null}
      {page.state === 'preparing' ? (
        <p role="status" className="py-4 leading-7 text-muted-foreground">
          {m.reporter_history_preparing()}
        </p>
      ) : null}
      {selectedUnavailable ? (
        <p role="alert" className="border-s-2 border-destructive ps-4 leading-7">
          {m.reporter_history_selected_unavailable()}
        </p>
      ) : null}
      {page.entries.length > 0 ? (
        <ol className="space-y-2" aria-label={m.reporter_history_heading()}>
          {page.entries.map((entry) => (
            <HistoryEntry
              key={entry.id}
              entry={entry}
              peers={page.entries.map((item) => item.id)}
              selected={(returnId ?? page.selectedReportId) === entry.id}
              query={query}
              {...(onOpenStatus ? { onOpenStatus } : {})}
            />
          ))}
        </ol>
      ) : page.state === 'ready' && !selectedUnavailable && page.nextCursor === null ? (
        <p role="status" className="py-4 leading-7 text-muted-foreground">
          {m.reporter_history_empty()}
        </p>
      ) : page.state === 'ready' && page.entries.length === 0 && !selectedUnavailable ? (
        <p role="status" className="py-4 leading-7 text-muted-foreground">
          {m.reporter_history_sparse()}
        </p>
      ) : null}
      {page.state === 'ready' && page.nextCursor !== null ? (
        <nav aria-label={m.reporter_history_heading()} className="flex flex-wrap justify-end border-t pt-5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={historyControl}
            onClick={() => void onContinue()}
          >
            {m.reporter_history_continue()}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

function historyTargetLabel({ target, targetSummary }: ReporterHistoryEntry): string {
  if (targetSummary.state === 'unavailable') return m.reporter_history_item_unavailable();
  if (target.kind === 'manuscript') return m.reporter_status_manuscript();
  return targetSummary.label || (target.kind === 'account' ? m.public_account_heading() : m.reporter_status_target());
}

function historyTargetHref({ target, targetSummary, revisionId, actions }: ReporterHistoryEntry) {
  if (targetSummary.state !== 'available' || actions.target?.href !== targetSummary.href) return null;
  if (target.kind === 'account') return localizeHref(targetSummary.href);
  if (target.kind === 'manuscript')
    return revisionId && isManuscriptOpeningHref(target.id, targetSummary.href)
      ? localizeHref(`/books/${target.id}/read?view=opening&openingRevision=${revisionId}`)
      : null;
  // The other native targets identify API resources. A bare post ID has no Web reader of its own.
  if (target.kind === 'thread') return threadLocation(getLocale(), { id: target.id });
  if (target.kind === 'post')
    return revisionId ? exactRevisionHref({ postId: target.id, revisionId }, getLocale()) : null;
  if (target.kind === 'subject') return localizeHref(`/subjects/${target.id}`);
  if (target.kind === 'realm') return localizeHref(`/realms/${target.id}`);
  return null;
}

function HistoryEntry({
  entry,
  peers,
  selected,
  query,
  onOpenStatus,
}: {
  entry: ReporterHistoryEntry;
  peers: readonly string[];
  selected: boolean;
  query: ReporterHistoryQuery;
  onOpenStatus?: (reportId: string, cursor?: string) => Promise<void>;
}) {
  const marker = useId();
  const chapter = useContext(ChapterContext);
  const targetHref = historyTargetHref(entry);
  const isChapter = entry.target.kind === 'manuscript' && entry.targetSummary.state === 'available' && !targetHref;
  const progress = chapter?.progress?.entry === entry ? chapter.progress.state : null;
  const targetLabel = historyTargetLabel(entry);
  const reason = submittedReason(entry.reason);
  const code = reason === entry.reason && /^[a-z][a-z0-9_.:-]*[_:.][a-z0-9_.:-]+$/.test(reason);
  const kind = entry.targetSummary.state === 'available' ? reportTargetKind(entry.target.kind) : null;
  const statusHref = localizeHref(reporterHistoryStatusHref(entry.id, query.cursor, query.reportId));
  return (
    <ListRow
      id={`report-${entry.id}`}
      aria-current={selected || undefined}
      data-selected={selected || undefined}
      className="scroll-mt-24 rounded-lg px-2 py-3 data-[selected=true]:bg-muted sm:p-4"
    >
      <ListRowLink
        href={statusHref}
        data-reporter-status
        data-report-id={entry.id}
        aria-label={m.reporter_status_view()}
        aria-describedby={marker}
        onClick={(event) => {
          if (
            !onOpenStatus ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          void onOpenStatus(entry.id, query.cursor);
        }}
      />
      <div className="flex items-center gap-3">
        <div id={marker} className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Badge
              variant={entry.outcome === 'actioned' ? 'default' : 'secondary'}
              className="h-auto whitespace-normal wrap-anywhere"
            >
              {outcomeLabel(entry)}
            </Badge>
            <span>{code ? m.report_other() : reason}</span>
            {kind && kind !== targetLabel ? <span className="text-muted-foreground">{kind}</span> : null}
          </div>
          <ContentItemHeading className="text-base font-semibold leading-snug sm:text-lg">
            {targetLabel}
          </ContentItemHeading>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              {m.reporter_status_submitted()} <ReportTime instant={entry.createdAt} />
            </span>
            {entry.resolvedAt ? (
              <span>
                {entry.outcome === 'withdrawn' ? m.moderation_queue_resolved_at() : m.reporter_status_reviewed()}{' '}
                <ReportTime instant={entry.resolvedAt} />
              </span>
            ) : null}
            <ListRowControl>
              <ReportMarker id={entry.id} peers={peers} />
            </ListRowControl>
          </div>
        </div>
        <span aria-hidden="true" className="hidden items-center gap-1 text-sm font-medium md:flex">
          {m.reporter_status_view()}
          <ChevronRight className="size-4 rtl:rotate-180" />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5">
        <span aria-hidden="true" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold md:hidden">
          {m.reporter_status_view()} <ChevronRight className="size-4 rtl:rotate-180" />
        </span>
        {targetHref ? (
          <ListRowControl>
            <a
              className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4"
              href={targetHref}
              aria-describedby={marker}
            >
              {entry.target.kind === 'post' ? m.moderation_reported_revision_label() : m.reporter_status_target()}
            </a>
          </ListRowControl>
        ) : null}
        {code || selected || !targetHref || entry.revisionId || entry.ruleRef ? (
          <ListRowControl className="min-w-0 max-w-full">
            <HistoryReference entry={entry} code={code} />
          </ListRowControl>
        ) : null}
        {isChapter ? (
          <ListRowControl>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={historyControl}
                data-reporter-chapter
                disabled={!chapter || chapter.progress?.state === 'pending'}
                aria-busy={progress === 'pending'}
                onClick={() => void chapter?.open(entry)}
              >
                {progress === 'pending' ? m.book_reader_loading() : m.book_reader_open_chapter()}
              </Button>
            </div>
            {progress === 'failed' ? (
              <p role="alert" className="text-sm leading-6">
                {m.book_reader_selection_unavailable()}
              </p>
            ) : null}
          </ListRowControl>
        ) : null}
      </div>
    </ListRow>
  );
}

function HistoryReference({ entry, code }: { entry: ReporterHistoryEntry; code: boolean }) {
  return (
    <ModerationReference
      stacked
      fields={[
        { label: m.reporter_status_report_id(), value: entry.id },
        ...(code ? [{ label: m.moderation_reason_label(), value: <code>{entry.reason}</code> }] : []),
        ...(entry.targetSummary.state === 'available'
          ? [{ label: m.reporter_status_target(), value: entry.target.id }]
          : []),
        ...(entry.revisionId ? [{ label: m.reporter_status_revision(), value: entry.revisionId }] : []),
        // A report can cite a rule on the very Post that was later withheld.
        ...ruleReferences(entry.ruleRef).filter(
          ({ value }) => entry.targetSummary.state === 'available' || value !== entry.target.id,
        ),
      ]}
    />
  );
}
