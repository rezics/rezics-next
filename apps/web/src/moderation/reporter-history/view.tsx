import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ContentItem } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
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
  focus,
}: {
  visitKey: string;
  initial: ReporterHistoryVisit;
  navigation?: ReporterHistoryNavigation;
  read: ReporterHistoryReader;
  focus?: ReporterHistoryFocus;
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
      focus?.arrive(boundary.current, journey.operands(), journey.isConnected);
  }, [focus, journey, result]);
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
          onSelect={(reportId) => journey.select(reportId)}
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
  onSelect = () => undefined,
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
  onSelect?: (reportId: string) => void | Promise<void>;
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
            onSelect={onSelect}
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
  onSelect,
  onContinue,
  onOpenStatus,
}: {
  page: HistoryPage;
  query: ReporterHistoryQuery;
  onSelect: (reportId: string) => void | Promise<void>;
  onOpenStatus?: (reportId: string, cursor?: string) => Promise<void>;
  onContinue: Retry;
}) {
  const selectedUnavailable =
    page.state === 'ready' && query.reportId !== undefined && page.selectedReportId !== query.reportId;
  return (
    <div className="min-w-0 space-y-3">
      {page.state === 'ready' && page.entries.length > 0 ? (
        <p role="status" className="sr-only">
          {m.reporter_history_ready()}
        </p>
      ) : null}
      {page.entries.some((entry) => entry.id !== page.selectedReportId) ? (
        <p id="reporter-history-actions" className="text-sm leading-6 text-muted-foreground">
          {m.reporter_history_actions_hint()}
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
        <ol className="divide-y divide-border" aria-label={m.reporter_history_heading()}>
          {page.entries.map((entry) => (
            <HistoryEntry
              key={entry.id}
              entry={entry}
              selected={page.selectedReportId === entry.id}
              query={query}
              onSelect={onSelect}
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
  selected,
  query,
  onSelect,
  onOpenStatus,
}: {
  entry: ReporterHistoryEntry;
  selected: boolean;
  query: ReporterHistoryQuery;
  onSelect: (reportId: string) => void | Promise<void>;
  onOpenStatus?: (reportId: string, cursor?: string) => Promise<void>;
}) {
  const marker = useId();
  const chapter = useContext(ChapterContext);
  const targetHref = historyTargetHref(entry);
  const isChapter = entry.target.kind === 'manuscript' && entry.targetSummary.state === 'available' && !targetHref;
  const progress = chapter?.progress?.entry === entry ? chapter.progress.state : null;
  const targetLabel = historyTargetLabel(entry);
  const kind = entry.targetSummary.state === 'available' ? reportTargetKind(entry.target.kind) : null;
  const statusHref = selected ? localizeHref(reporterHistoryStatusHref(entry.id, query.cursor)) : undefined;
  return (
    <ContentItem
      title={targetLabel}
      {...(targetHref ? { href: targetHref } : {})}
      aria-current={selected || undefined}
      data-selected={selected || undefined}
      className="border-s-2 border-s-transparent ps-3 data-[selected=true]:border-s-primary"
      context={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge
            variant={entry.outcome === 'actioned' ? 'default' : 'secondary'}
            className="h-auto min-h-5 max-w-full whitespace-normal wrap-anywhere"
          >
            {outcomeLabel(entry)}
          </Badge>
          <span id={marker}>
            <ReportMarker id={entry.id} />
          </span>
          {kind && kind !== targetLabel ? <span className="text-muted-foreground">{kind}</span> : null}
          <span className="min-w-0 wrap-anywhere">
            <span className="sr-only">{m.moderation_reason_label()} </span>
            {submittedReason(entry.reason)}
          </span>
        </div>
      }
      metadata={
        <dl className="flex w-full flex-wrap gap-x-5 gap-y-1 text-sm">
          <div className="flex flex-wrap gap-x-2">
            <dt>{m.reporter_status_submitted()}</dt>
            <dd>
              <ReportTime instant={entry.createdAt} />
            </dd>
          </div>
          {entry.resolvedAt ? (
            <div className="flex flex-wrap gap-x-2">
              <dt>{entry.outcome === 'withdrawn' ? m.moderation_queue_resolved_at() : m.reporter_status_reviewed()}</dt>
              <dd>
                <ReportTime instant={entry.resolvedAt} />
              </dd>
            </div>
          ) : null}
        </dl>
      }
      preview={selected || !targetHref || entry.revisionId ? <HistoryReference entry={entry} /> : undefined}
      actions={
        <div
          className="min-w-0 space-y-2"
          role="group"
          aria-label={targetLabel}
          aria-describedby={selected ? undefined : 'reporter-history-actions'}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {statusHref ? (
              <a
                href={statusHref}
                data-reporter-status
                aria-describedby={marker}
                data-report-id={entry.id}
                className={buttonVariants({
                  variant: 'default',
                  size: 'sm',
                  className: historyControl,
                })}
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
              >
                {m.reporter_status_view()}
              </a>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={historyControl}
                aria-describedby={marker}
                data-report-id={entry.id}
                onClick={() => void onSelect(entry.id)}
              >
                {m.reporter_history_select()}
              </Button>
            )}
            {isChapter ? (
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
            ) : null}
          </div>
          {isChapter && progress === 'failed' ? (
            <p role="alert" className="text-sm leading-6">
              {m.book_reader_selection_unavailable()}
            </p>
          ) : null}
        </div>
      }
    />
  );
}

function HistoryReference({ entry }: { entry: ReporterHistoryEntry }) {
  return (
    <ModerationReference
      stacked
      fields={[
        { label: m.reporter_status_report_id(), value: entry.id },
        ...(entry.targetSummary.state === 'available'
          ? [{ label: m.reporter_status_target(), value: `${entry.target.kind} ${entry.target.id}` }]
          : []),
        ...(entry.revisionId ? [{ label: m.reporter_status_revision(), value: entry.revisionId }] : []),
      ]}
    />
  );
}
