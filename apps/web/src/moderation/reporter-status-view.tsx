import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { privateReaderHeaders } from './private-reader-origin';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { ArrowLeft, Check, CircleCheck, CircleMinus, Clock3, Copy, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { readWithin } from '../kernel/read-deadline';
import { CitedRule, ruleReferences } from './cited-rule';
import {
  createReporterStatusJourney,
  type ReporterStatusRead,
  type ReporterStatusNavigation,
  type ReporterStatusReader,
  type ReporterStatusResult,
} from './reporter-status-read-model';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import type { ReporterHistoryFocus } from './reporter-history/focus';
import { browserObservation } from '../reader/lifetime/index';
import type { ReporterStatus } from './reporter-status-model';
import { privateReaderSessionSource } from './private-reader-lifetime';
import { ModerationReference } from './presentation';
import { ReportTime, reportTargetKind, submittedReason } from '../report/submission';
import { ResourceIdentifier } from '../resource-identifier';

type StatusReturn = {
  returnHref?: string;
  returnLabel?: string;
  onReturn?: () => void | Promise<void>;
};

type RetryActivation = { keyboard: boolean; source: HTMLButtonElement };
type Retry = (activation?: RetryActivation) => void | Promise<void>;
type WithdrawalReadback = Extract<ReporterStatusResult, { state: 'withdrawn' }> & { following?: boolean };
const withdrawalDelays = [1_500, 3_000, 6_000];
type Withdrawal = { submit: () => void | Promise<void>; pending: boolean; failed: boolean };

const statusControl = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';
const statusHeading =
  'text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-3xl';

/** The served page and its stories share this composition within the site's AppShell. */
export function ReporterStatusPage(
  props: (
    | { report: ReporterStatus; isCurrent?: () => boolean; onRefresh?: Retry; withdrawal?: Withdrawal }
    | { onRetry: Retry; readback?: WithdrawalReadback }
    | { state: 'loading' | 'concealed' | 'closed' }
  ) &
    StatusReturn,
) {
  return (
    <section
      className="mx-auto w-full min-w-0 max-w-4xl wrap-anywhere py-3 sm:py-6"
      aria-labelledby="reporter-status-heading"
      aria-busy={
        ('state' in props && props.state === 'loading') || ('readback' in props && props.readback?.read === 'loading')
      }
    >
      <div className="space-y-4">
        <div>
          <a
            href={props.returnHref ?? localizeHref('/inbox')}
            data-reporter-history-return={props.returnHref ? '' : undefined}
            onClick={(event) => {
              if (
                !props.onReturn ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              void props.onReturn();
            }}
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm text-sm font-medium whitespace-normal text-muted-foreground underline-offset-4 wrap-anywhere hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            {props.returnLabel ?? (props.returnHref ? m.reporter_history_return() : m.reporter_status_back())}
          </a>
        </div>
        {'report' in props ? (
          <ReporterStatusView {...props} />
        ) : 'readback' in props && props.readback ? (
          <WithdrawalReceipt readback={props.readback} onRetry={props.onRetry} />
        ) : 'onRetry' in props ? (
          <ReporterStatusFailure onRetry={props.onRetry} />
        ) : (
          <ReporterStatusReadState state={props.state} />
        )}
      </div>
    </section>
  );
}

const readCurrent: ReporterStatusReader = (data, context) =>
  readWithin(
    async (signal) => {
      const { readReporterStatus } = await import('./reporter-status-read');
      const headers = context
        ? {
            ...(await privateReaderHeaders(context.origin, `report:${data.id}`)),
            ...(context.confirmed ? { 'X-Confirmed-Withdrawal': '1' } : {}),
          }
        : {};
      signal.throwIfAborted();
      if (context && !context.isCurrent()) throw new Error('Report visit ended');
      return readReporterStatus({ data, signal, headers });
    },
    undefined,
    10_000,
  );

type StatusVisitProps = {
  initial: ReporterStatusRead;
  navigation?: ReporterStatusNavigation;
  historyReturn?: (loadedReportId?: string) => StatusReturn;
  focus?: ReporterHistoryFocus;
};

/** Default route composition, with synchronous observation of the real browser session cache. */
export function ReporterStatusCurrent(props: StatusVisitProps) {
  return <ReporterStatusVisit key={props.initial.generation} {...props} />;
}

function ReporterStatusVisit({ initial, navigation, historyReturn, focus }: StatusVisitProps) {
  const cache = useQueryClient();
  const locale = getLocale();
  const [original] = useState({ cache, initial, navigation, locale });
  const journey = useMemo(
    () => createReporterStatusJourney(original.cache, original.initial, readCurrent, original.navigation),
    [original],
  );
  if (
    locale !== original.locale ||
    cache !== original.cache ||
    navigation !== original.navigation ||
    initial.id !== original.initial.id ||
    initial.generation !== original.initial.generation
  )
    journey.retire();
  const result = useSyncExternalStore(journey.subscribe, journey.snapshot, journey.serverSnapshot);
  const boundary = useRef<HTMLDivElement>(null);
  const intent = useRef<{ id: string; subject: string; idempotencyKey: string; csrf: string } | null>(null);
  const withdrawalInFlight = useRef(false);
  const [checks, setChecks] = useState(0);
  const delay = result.state === 'withdrawn' && result.read === 'pending' ? (withdrawalDelays[checks] ?? null) : null;
  useVisibleRead(result, delay, () => {
    if (!journey.isConnected() || journey.snapshot() !== result) return;
    setChecks((count) => count + 1);
    void journey.retry();
  });
  const [withdrawalPhase, setWithdrawalPhase] = useState<'idle' | 'pending' | 'failed'>('idle');
  async function withdraw() {
    const current = journey.snapshot();
    if (withdrawalInFlight.current || !journey.canWithdraw() || current.state !== 'loaded') return;
    const session = privateReaderSessionSource(cache).read();
    if (session?.state !== 'signed-in' || !session.csrfToken || session.subject !== current.report.reporterId) return;
    const command = intent.current ?? {
      id: current.report.id,
      subject: current.report.reporterId,
      idempotencyKey: crypto.randomUUID(),
      csrf: session.csrfToken,
    };
    if (command.id !== current.report.id || command.subject !== session.subject || command.csrf !== session.csrfToken)
      return;
    intent.current = command;
    withdrawalInFlight.current = true;
    setWithdrawalPhase('pending');
    let confirmed = false;
    let dispatched = false;
    try {
      const response = await readWithin(
        async (signal) => {
          const { withdrawReporterStatus } = await import('./reporter-withdrawal');
          signal.throwIfAborted();
          if (!journey.canWithdraw() || journey.snapshot() !== current) return;
          const { csrf, ...data } = command;
          dispatched = true;
          return withdrawReporterStatus({ data, headers: { 'X-CSRF-Token': csrf } });
        },
        undefined,
        15_000,
      );
      if (!journey.canWithdraw() || journey.snapshot() !== current) return;
      confirmed = response === 'withdrawn';
    } catch {
      // An uncertain command keeps its key. A current report can still resolve the open review.
    } finally {
      if (dispatched && journey.canWithdraw() && journey.snapshot() === current)
        await journey.revalidateWithdrawal(confirmed ? 'withdrawn' : 'revalidate');
      withdrawalInFlight.current = false;
      if (journey.isConnected()) {
        const latest = journey.snapshot();
        const settled = latest.state === 'loaded' && latest.report.outcome !== null;
        setWithdrawalPhase(confirmed || settled ? 'idle' : 'failed');
      }
    }
  }
  const concealed = result.state === 'concealed' || result.state === 'closed';
  if (concealed || result.state === 'withdrawn' || (result.state === 'loaded' && result.report.outcome !== null))
    intent.current = null;
  const session = privateReaderSessionSource(cache).read();
  const offerWithdrawal =
    result.state === 'loaded' &&
    result.report.outcome === null &&
    session?.state === 'signed-in' &&
    !!session.csrfToken &&
    session.subject === result.report.reporterId;
  const loadedReportId =
    result.state === 'loaded'
      ? result.report.id
      : result.state === 'withdrawn' && result.read === 'pending'
        ? result.reportId
        : undefined;
  useEffect(() => {
    if (!isStatusLoading(result) && boundary.current)
      focus?.arriveStatus(boundary.current, initial.id, journey.isConnected);
  }, [focus, initial.id, journey, result]);
  return (
    <div
      ref={boundary}
      onClickCapture={(event) => {
        if (concealed) return;
        const source = (event.target as Element).closest<HTMLElement>('a[data-reporter-history-return]');
        if (source && event.detail === 0 && journey.isConnected()) {
          const observation = browserObservation(cache).getSnapshot();
          focus?.activate(source, () => {
            const next = browserObservation(cache).getSnapshot();
            return (
              getLocale() === original.locale &&
              observation.state === 'signed-in' &&
              next.state === 'signed-in' &&
              observation.observation === next.observation
            );
          });
        }
        if ((event.target as Element).closest('a') && !journey.isConnected()) event.preventDefault();
      }}
    >
      <ReporterStatusResultPage
        result={result}
        following={delay !== null}
        onRetry={() => journey.retry()}
        onRefresh={() => {
          if (!withdrawalInFlight.current) return journey.refresh();
        }}
        {...(offerWithdrawal
          ? {
              withdrawal: {
                submit: withdraw,
                pending: withdrawalPhase === 'pending',
                failed: withdrawalPhase === 'failed',
              },
            }
          : {})}
        isCurrent={journey.isCurrent}
        retryFocusScope={journey}
        isRetryFocusScopeCurrent={journey.isConnected}
        {...(concealed
          ? { returnHref: localizeHref('/moderation/reports'), returnLabel: m.reporter_history_heading() }
          : historyReturn?.(loadedReportId))}
      />
    </div>
  );
}

function isStatusLoading(result: ReporterStatusResult) {
  return result.state === 'loading' || (result.state === 'withdrawn' && result.read === 'loading');
}

export function ReporterStatusResultPage({
  result,
  following = false,
  onRetry,
  onRefresh,
  withdrawal,
  isCurrent,
  retryFocusScope,
  isRetryFocusScopeCurrent,
  ...returnProps
}: StatusReturn & {
  result: ReporterStatusResult;
  following?: boolean;
  onRetry: Retry;
  onRefresh?: Retry;
  withdrawal?: Withdrawal;
  isCurrent?: () => boolean;
  retryFocusScope?: object;
  isRetryFocusScopeCurrent?: () => boolean;
}) {
  const boundary = useRef<HTMLDivElement>(null);
  const retryFocusGeneration = useRef(0);
  const [retryFocus, setRetryFocus] = useState<{
    id: number;
    scope: object;
    source: HTMLButtonElement;
    settled: boolean;
  } | null>(null);
  async function retry(activation?: RetryActivation) {
    const request =
      activation?.keyboard && retryFocusScope && isRetryFocusScopeCurrent?.()
        ? {
            id: ++retryFocusGeneration.current,
            scope: retryFocusScope,
            source: activation.source,
            settled: false,
          }
        : null;
    if (request) setRetryFocus(request);
    try {
      await onRetry();
    } finally {
      if (request) setRetryFocus((current) => (current?.id === request.id ? { ...request, settled: true } : current));
    }
  }
  useEffect(() => {
    if (!retryFocus) return;
    const document = boundary.current?.ownerDocument;
    if (!document) return;
    const retire = () => setRetryFocus((current) => (current?.id === retryFocus.id ? null : current));
    const focusMoved = (event: FocusEvent) => {
      if (event.target === retryFocus.source) return;
      if (event.target === document.body && !retryFocus.source.isConnected) return;
      retire();
    };
    const pointerMoved = () => retire();
    const tabbed = (event: KeyboardEvent) => {
      if (event.key === 'Tab') retire();
    };
    document.addEventListener('focusin', focusMoved, true);
    document.addEventListener('pointerdown', pointerMoved, true);
    document.addEventListener('keydown', tabbed, true);
    return () => {
      document.removeEventListener('focusin', focusMoved, true);
      document.removeEventListener('pointerdown', pointerMoved, true);
      document.removeEventListener('keydown', tabbed, true);
    };
  }, [retryFocus]);
  useEffect(() => {
    if (!retryFocus) return;
    const retire = () => setRetryFocus((current) => (current?.id === retryFocus.id ? null : current));
    if (
      retryFocus.scope !== retryFocusScope ||
      !isRetryFocusScopeCurrent?.() ||
      result.state === 'concealed' ||
      result.state === 'closed'
    ) {
      retire();
      return;
    }
    if (!retryFocus.settled || isStatusLoading(result)) return;
    const root = boundary.current;
    const heading = root?.querySelector<HTMLHeadingElement>('h1#reporter-status-heading');
    const document = root?.ownerDocument;
    if (
      heading &&
      document &&
      (document.activeElement === retryFocus.source ||
        document.activeElement === document.body ||
        !retryFocus.source.isConnected)
    )
      heading.focus();
    retire();
  }, [retryFocus, result, retryFocusScope, isRetryFocusScopeCurrent]);
  const page =
    result.state === 'loaded' ? (
      <ReporterStatusPage
        report={result.report}
        {...(onRefresh ? { onRefresh } : {})}
        {...(withdrawal ? { withdrawal } : {})}
        {...(isCurrent ? { isCurrent } : {})}
        {...returnProps}
      />
    ) : result.state === 'withdrawn' ? (
      <ReporterStatusPage readback={{ ...result, following }} onRetry={retry} {...returnProps} />
    ) : result.state === 'unavailable' ? (
      <ReporterStatusPage onRetry={retry} {...returnProps} />
    ) : (
      <ReporterStatusPage state={result.state} {...returnProps} />
    );
  return <div ref={boundary}>{page}</div>;
}

export function ReporterStatusReadState({ state }: { state: 'loading' | 'concealed' | 'closed' }) {
  return (
    <div className="space-y-6">
      <h1 id="reporter-status-heading" tabIndex={-1} className={statusHeading}>
        {m.reporter_status_heading()}
      </h1>
      <p role="status" className="leading-7 text-muted-foreground">
        {state === 'loading'
          ? m.reporter_status_read_loading()
          : state === 'closed'
            ? m.reporter_status_read_closed()
            : m.reporter_status_read_concealed()}
      </p>
    </div>
  );
}

/** Only the current receipt can name a profile. The submitted ID survives a rename or loss of access. */
function ReportIdentity({ report, checkTarget }: { report: ReporterStatus; checkTarget?: Retry | undefined }) {
  const heading = useId();
  const kind = reportTargetKind(report.target.kind);
  const available = report.targetAvailability === 'available';
  const account = report.target.kind === 'account';
  const handle = account && available && report.currentAccountHandle;
  const availability = account
    ? available
      ? m.reporter_status_profile_available()
      : m.reporter_status_profile_unavailable()
    : available
      ? m.reporter_status_available()
      : m.moderation_target_unavailable();
  return (
    <div className="min-w-0 space-y-1 text-start text-sm text-muted-foreground">
      <section aria-labelledby={heading}>
        <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <ContentItemHeading id={heading} className="text-base font-semibold text-foreground">
            {m.reporter_status_target()}
          </ContentItemHeading>
          {handle ? (
            <span>
              {m.reporter_status_profile_handle()}{' '}
              <bdi className="text-base font-semibold text-foreground">@{handle}</bdi>
            </span>
          ) : (
            <span>{availability}</span>
          )}
          {checkTarget && (
            <Button
              size="sm"
              variant="link"
              className="ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere px-0"
              onClick={() => void checkTarget()}
            >
              {m.reporter_status_check_target()}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-16">{kind}</span>
          <ResourceIdentifier full label={kind} value={report.target.id} />
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="min-w-16">{m.reporter_status_report_id()}</span>
        <ResourceIdentifier full label={m.reporter_status_report_id()} value={report.id} />
      </div>
    </div>
  );
}

export function ReporterStatusView({
  report,
  isCurrent,
  onRefresh,
  withdrawal,
}: {
  report: ReporterStatus;
  isCurrent?: () => boolean;
  onRefresh?: Retry;
  withdrawal?: Withdrawal;
}) {
  const reason = submittedReason(report.reason);
  const status =
    report.outcome === 'actioned'
      ? { label: m.moderation_actioned(), explanation: m.reporter_status_actioned_explanation(), icon: CircleCheck }
      : report.outcome === 'dismissed'
        ? { label: m.moderation_dismissed(), explanation: m.reporter_status_dismissed_explanation(), icon: CircleMinus }
        : report.outcome === 'withdrawn'
          ? {
              label: m.reporter_status_withdrawn(),
              explanation: m.reporter_status_withdrawn_explanation(),
              icon: CircleMinus,
            }
          : { label: m.reporter_status_pending(), explanation: m.reporter_status_pending_explanation(), icon: Clock3 };
  const StatusIcon = status.icon;
  return (
    <article
      className="space-y-6 wrap-anywhere"
      aria-labelledby="reporter-status-heading"
      onClickCapture={(event) => {
        if (isCurrent && !isCurrent()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <header className="grid min-w-0 items-start gap-4 border-b pb-6 md:grid-cols-[minmax(0,1fr)_fit-content(40%)]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 id="reporter-status-heading" tabIndex={-1} className={statusHeading}>
              {m.reporter_status_heading()}
            </h1>
            <Badge
              aria-live="polite"
              variant={report.outcome === 'actioned' ? 'default' : 'secondary'}
              className="h-auto min-h-5 max-w-full whitespace-normal wrap-anywhere"
            >
              <StatusIcon aria-hidden="true" />
              {status.label}
            </Badge>
          </div>
          <p className="max-w-prose text-base leading-7">{status.explanation}</p>
          <ReportIdentity report={report} checkTarget={report.outcome === null ? undefined : onRefresh} />
        </div>
        {report.outcome === null && (onRefresh || withdrawal) && (
          <div className="flex flex-wrap gap-2">
            {onRefresh ? (
              <Button
                variant="outline"
                className={statusControl}
                disabled={withdrawal?.pending}
                onClick={() => void onRefresh()}
              >
                <RefreshCw aria-hidden="true" />
                {m.reporter_status_refresh()}
              </Button>
            ) : null}
            {withdrawal ? (
              <WithdrawReportControl report={report} withdrawal={withdrawal} canAct={isCurrent ?? (() => true)} />
            ) : null}
          </div>
        )}
      </header>
      <div className="grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(13rem,0.54fr)] md:gap-9">
        <div className="min-w-0 space-y-4 md:col-start-1 md:row-start-1">
          <section aria-labelledby="reporter-status-submission" className="space-y-3">
            <ContentItemHeading id="reporter-status-submission" level={2} className="text-xl font-semibold">
              {m.reporter_status_submission()}
            </ContentItemHeading>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <ContentItemHeading level={3} className="text-sm font-medium text-muted-foreground">
                {m.moderation_reason_label()}
              </ContentItemHeading>
              <p className="font-medium">{reason}</p>
            </div>
            <CitedRule report={report} />
            {report.evidence ? (
              <div className="space-y-2">
                <ContentItemHeading level={3} className="text-sm font-medium text-muted-foreground">
                  {m.reporter_status_evidence()}
                </ContentItemHeading>
                <p className="max-w-prose border-s-2 ps-4 leading-7 whitespace-pre-wrap wrap-anywhere">
                  {report.evidence}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{m.reporter_status_evidence_empty()}</p>
            )}
            <p className="text-sm leading-6 text-muted-foreground">{m.reporter_status_privacy()}</p>
          </section>
        </div>
        <section
          aria-labelledby="reporter-status-timeline"
          className="min-w-0 space-y-4 border-t pt-4 md:border-t-0 md:pt-0 md:col-start-2 md:row-start-1 md:border-s md:ps-6"
        >
          <ContentItemHeading id="reporter-status-timeline" level={2} className="text-base font-semibold">
            {m.reporter_status_timeline()}
          </ContentItemHeading>
          <ol aria-label={m.reporter_status_timeline()} className="grid gap-5 sm:grid-cols-2 md:grid-cols-1">
            <li className="flex gap-3">
              <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{m.reporter_status_submitted()}</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  <ReportTime instant={report.createdAt} />
                </p>
              </div>
            </li>
            {report.outcome !== null ? (
              <li className="flex gap-3">
                <StatusIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {report.outcome === 'withdrawn' ? m.moderation_queue_resolved_at() : m.reporter_status_reviewed()}
                  </p>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {report.resolvedAt ? (
                      <ReportTime instant={report.resolvedAt} />
                    ) : (
                      m.reporter_status_review_time_unavailable()
                    )}
                  </p>
                </div>
              </li>
            ) : null}
          </ol>
        </section>
      </div>
      <ReportReference key={report.id} report={report} {...(isCurrent ? { isCurrent } : {})} />
    </article>
  );
}

const alwaysCurrent = () => true;

function ReportReference({ report, isCurrent = alwaysCurrent }: { report: ReporterStatus; isCurrent?: () => boolean }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const lifetime = useRef(0);
  const copyGeneration = useRef(0);
  const manualReferenceRef = useRef<HTMLTextAreaElement>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const manualFocus = useRef<{
    source: HTMLButtonElement;
    details: HTMLDetailsElement;
    report: ReporterStatus;
    isCurrent: () => boolean;
    referenceText: string;
    lifetime: number;
    generation: number;
  } | null>(null);
  const manualFocusCleanup = useRef<(() => void) | null>(null);
  function cancelManualFocus(generation?: number) {
    if (generation !== undefined && manualFocus.current?.generation !== generation) return;
    manualFocus.current = null;
    manualFocusCleanup.current?.();
    manualFocusCleanup.current = null;
  }
  useEffect(() => {
    lifetime.current++;
    return () => {
      lifetime.current++;
    };
  }, [report]);
  useEffect(() => () => cancelManualFocus(), [report, isCurrent]);
  const reference: { label: string; value: string; context?: string }[] = [
    { label: m.reporter_status_report_id(), value: report.id },
    { label: m.reporter_status_target(), value: report.target.id, context: report.target.kind },
    ...(report.revisionId ? [{ label: m.reporter_status_revision(), value: report.revisionId }] : []),
    ...ruleReferences(report.ruleRef),
  ];
  const referenceText = reference
    .map(({ label, value, context }) => `${label}: ${context ? context + ' ' : ''}${value}`)
    .join('\n');
  useEffect(() => {
    const activation = manualFocus.current;
    if (copyState !== 'failed' || !activation) return;
    const textarea = manualReferenceRef.current;
    if (
      activation.report !== report ||
      activation.isCurrent !== isCurrent ||
      activation.referenceText !== referenceText ||
      activation.lifetime !== lifetime.current ||
      activation.generation !== copyGeneration.current ||
      !isCurrent() ||
      !activation.details.isConnected ||
      !activation.details.open ||
      !activation.source.isConnected ||
      activation.source.ownerDocument.activeElement !== activation.source ||
      !textarea
    ) {
      cancelManualFocus();
      return;
    }
    cancelManualFocus();
    textarea.focus();
    textarea.select();
  }, [copyState, isCurrent, referenceText, report]);
  async function copy(keyboard: boolean, source: HTMLButtonElement) {
    cancelManualFocus();
    if (!isCurrent()) return;
    const mounted = lifetime.current;
    const attempt = ++copyGeneration.current;
    const details = source.closest('details');
    if (keyboard && details) {
      manualFocus.current = {
        source,
        details,
        report,
        isCurrent,
        referenceText,
        lifetime: mounted,
        generation: attempt,
      };
      const document = source.ownerDocument;
      const retire = () => cancelManualFocus();
      const focusMoved = (event: FocusEvent) => {
        if (event.target !== source) retire();
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') retire();
      };
      const collapsed = () => {
        if (!details.open) retire();
      };
      document.addEventListener('focusin', focusMoved, true);
      document.addEventListener('pointerdown', retire, true);
      document.addEventListener('keydown', tabbed, true);
      details.addEventListener('toggle', collapsed);
      manualFocusCleanup.current = () => {
        document.removeEventListener('focusin', focusMoved, true);
        document.removeEventListener('pointerdown', retire, true);
        document.removeEventListener('keydown', tabbed, true);
        details.removeEventListener('toggle', collapsed);
      };
    }
    const current = () => mounted === lifetime.current && attempt === copyGeneration.current && isCurrent();
    setCopyState('idle');
    try {
      await navigator.clipboard.writeText(referenceText);
      const accepted = current();
      cancelManualFocus(attempt);
      if (accepted) setCopyState('copied');
    } catch {
      if (current()) setCopyState('failed');
      else cancelManualFocus(attempt);
    }
  }
  return (
    <ModerationReference fields={reference} stacked>
      <div className="space-y-4 pb-3">
        <Button
          ref={copyButtonRef}
          variant="outline"
          className={statusControl}
          onClick={(event) =>
            void copy(
              event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget,
              event.currentTarget,
            )
          }
        >
          <Copy aria-hidden="true" />
          {m.reporter_status_copy()}
        </Button>
        {copyState === 'failed' && isCurrent() ? (
          <div className="space-y-3">
            <label className="block space-y-2 text-sm font-medium">
              <span>{m.reporter_status_reference()}</span>
              <Textarea
                ref={manualReferenceRef}
                className="min-h-24 font-mono select-text"
                readOnly
                rows={reference.length}
                value={referenceText}
              />
            </label>
            <Button
              variant="outline"
              className={statusControl}
              onClick={() => {
                cancelManualFocus();
                setCopyState('idle');
                copyButtonRef.current?.focus();
              }}
            >
              {m.board_feed_copy_close()}
            </Button>
          </div>
        ) : null}
        <p role="status" className="text-sm text-muted-foreground">
          {copyState === 'copied'
            ? m.reporter_status_copied()
            : copyState === 'failed'
              ? m.reporter_status_copy_failed()
              : null}
        </p>
      </div>
    </ModerationReference>
  );
}

function WithdrawalReceipt({ readback, onRetry }: { readback: WithdrawalReadback; onRetry: Retry }) {
  return (
    <div className="space-y-6">
      <h1 id="reporter-status-heading" tabIndex={-1} className={statusHeading}>
        {m.reporter_status_heading()}
      </h1>
      <div role="status" className="space-y-3">
        <Badge variant="secondary">
          <CircleMinus aria-hidden="true" />
          {m.reporter_status_withdrawn()}
        </Badge>
        <p className="max-w-prose leading-7">
          {readback.read === 'loading'
            ? m.reporter_status_read_loading()
            : readback.read === 'pending'
              ? m.mod_withdraw_pending()
              : m.mod_withdraw_unavailable()}
        </p>
      </div>
      {!readback.following && readback.read !== 'loading' ? (
        <StatusRetry onRetry={onRetry} label={m.reporter_status_refresh()} />
      ) : null}
    </div>
  );
}

export function ReporterStatusFailure({ onRetry }: { onRetry: Retry }) {
  return (
    <div className="space-y-6">
      <h1 id="reporter-status-heading" tabIndex={-1} className={statusHeading}>
        {m.reporter_status_heading()}
      </h1>
      <p role="alert" className="leading-7 text-muted-foreground">
        {m.reporter_status_unavailable()}
      </p>
      <StatusRetry onRetry={onRetry} label={m.sources_retry()} />
    </div>
  );
}

function StatusRetry({ onRetry, label }: { onRetry: Retry; label: string }) {
  const [retrying, setRetrying] = useState(false);
  async function retry(activation: RetryActivation) {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetry(activation);
    } catch {
      // Keep the control available for another explicit read.
    } finally {
      setRetrying(false);
    }
  }
  return (
    <Button
      className={statusControl}
      disabled={retrying}
      onClick={(event) =>
        void retry({
          keyboard: event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget,
          source: event.currentTarget,
        })
      }
    >
      {retrying ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
      {retrying ? m.reporter_status_retrying() : label}
    </Button>
  );
}

function WithdrawReportControl({
  report,
  withdrawal,
  canAct,
}: {
  report: ReporterStatus;
  withdrawal: Withdrawal;
  canAct: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const evidence = open && report.evidence ? Array.from(report.evidence.trim().replace(/\s+/gu, ' ')) : [];
  const { submit, pending, failed } = withdrawal;
  return (
    <div className="space-y-2">
      <AlertDialog open={open} onOpenChange={(value) => canAct() && setOpen(value)}>
        <AlertDialogTrigger render={<Button variant="outline" className={statusControl} disabled={pending} />}>
          {m.reporter_status_withdraw()}
        </AlertDialogTrigger>
        <AlertDialogContent
          initialFocus={cancel}
          className="max-h-[calc(100dvh-2rem)] min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-3 wrap-anywhere max-sm:p-4"
        >
          <AlertDialogHeader className="min-w-0 place-items-start text-start">
            <AlertDialogTitle>{m.reporter_status_withdraw_confirm()}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription
            render={<div />}
            className="-mx-1 min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain px-1 text-pretty"
          >
            <ReportIdentity report={report} />
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-medium text-foreground">{submittedReason(report.reason)}</span>
              <ReportTime instant={report.createdAt} />
            </p>
            <p>{m.reporter_status_withdraw_description()}</p>
            {evidence.length > 0 ? (
              <p className="border-s-2 ps-3">
                {m.reporter_status_evidence()}
                <bdi className="line-clamp-2 text-foreground">
                  {evidence.slice(0, 120).join('')}
                  {evidence.length > 120 ? '…' : null}
                </bdi>
              </p>
            ) : null}
          </AlertDialogDescription>
          <AlertDialogFooter className="min-w-0 sm:flex-wrap">
            <AlertDialogCancel ref={cancel} className={statusControl}>
              {m.reporter_status_withdraw_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className={statusControl}
              onClick={() => {
                if (!canAct()) return;
                setOpen(false);
                void submit();
              }}
            >
              {m.reporter_status_withdraw()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {m.reporter_status_withdraw_unavailable()}
        </p>
      ) : null}
    </div>
  );
}
