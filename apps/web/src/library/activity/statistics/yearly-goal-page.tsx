import { YEARLY_COMPLETION_GOAL_METRIC, YEARLY_GOAL_METRICS, type YearlyGoalMetric } from '@rezics/progress';
import { LibraryKinds, libraryKindLink } from '../../workspace/library-kinds';
import type { ReadingReportReader } from '@rezics/client/reading-report';
import { ReadingGoalProgress } from './reading-insights/book-portrait';
import { formatGoalTarget, parseGoalTarget } from './yearly-goal-target';
import { PageContent } from '../../../shell/page-content';
import { ResourceDetails } from '../../../resource-details';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ProgressRow } from '@rezics/ui/progress-row';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ActivityNavigation, StatisticsHeading } from '../navigation';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { reportPresentation } from '../private-diary/presentation';
import { UndatedLink } from '../private-diary/undated';
import { diaryReturnContext } from '../private-diary/address';
import { ReportedMonths, monthLink } from '../../reported-months';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { ReportedYearSummary } from '../private-diary/native';
import type { NativeYearlyGoal } from './yearly-goal-native';

const control = buttonVariants({
  variant: 'link',
  className: 'ui-control px-0 text-start',
});
const actionClass = 'ui-control';
const focusIndicator = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const useFocusEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

export type YearlyGoalSnapshot = NativeYearlyGoal;

export type YearlyGoalReadResult =
  | { state: 'ready'; value: YearlyGoalSnapshot }
  | { state: 'denied' | 'retired' | 'unavailable' };

/** The UI hands this exact command to its server adapter; the key is sent as the native header. */
export type YearlyGoalCommand = Readonly<{
  year: number;
  metric: YearlyGoalMetric;
  target: number | null;
  expectedRevision: string | null;
  idempotencyKey: string;
}>;

export type YearlyGoalWriteResult = {
  state:
    | 'applied'
    | 'stale'
    | 'uncertain'
    | 'denied'
    | 'retired'
    | 'unavailable'
    | 'key-conflict'
    | 'erased'
    | 'invalid';
};

/** Rejected transport promises are normalized at this boundary; a current read cannot confirm an uncertain write. */
export type YearlyGoalPageApi = {
  current?: () => boolean;
  read(year: number): Promise<YearlyGoalReadResult>;
  write(command: YearlyGoalCommand): Promise<YearlyGoalWriteResult>;
};

type Loaded = { state: 'loading' } | YearlyGoalReadResult;
type ReviewReason = 'stale' | 'key-conflict' | 'erased' | 'invalid';
type Operation =
  | null
  | 'sending'
  | 'refreshing'
  | 'review'
  | Exclude<YearlyGoalWriteResult['state'], 'applied' | 'retired' | ReviewReason>;
type PendingIntent = { command: YearlyGoalCommand; sender: YearlyGoalPageApi['write'] };
type FocusDestination = 'edit-input' | 'edit-action' | 'clear-action' | 'clear-confirm' | 'result';
type FocusRequest = {
  destination: FocusDestination;
  revision: number;
  generation: number;
  year: number | undefined;
  viewerSubject: string | null;
  api: YearlyGoalPageApi;
};

async function readCurrent(
  api: YearlyGoalPageApi,
  year: number,
  metric: YearlyGoalMetric,
): Promise<YearlyGoalReadResult> {
  try {
    const answer = await api.read(year);
    if (answer.state === 'ready' && (answer.value.year !== year || answer.value.metric !== metric))
      return { state: 'unavailable' };
    return answer;
  } catch {
    return { state: 'unavailable' };
  }
}

function goalLabel(metric: YearlyGoalMetric) {
  switch (metric) {
    case 'books':
      return m.library_yearly_goal_books();
    case 'pages':
      return m.library_yearly_goal_pages();
    case 'seconds':
      return m.library_yearly_goal_audio();
    default:
      return m.library_yearly_goal_all();
  }
}

function YearlyGoalScreen({
  year,
  metric,
  reader,
  sessionState,
  viewerSubject,
  api,
}: {
  year?: number | undefined;
  metric: YearlyGoalMetric;
  reader?: ReadingReportReader | undefined;
  sessionState: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  viewerSubject: string | null;
  api?: YearlyGoalPageApi | undefined;
}) {
  const locale = getLocale();
  const path = `/${locale}/library/goals`;
  const goalHref = (selectedYear: number, selectedMetric = metric) =>
    `${path}?year=${selectedYear}${selectedMetric === YEARLY_COMPLETION_GOAL_METRIC ? '' : `&metric=${selectedMetric}`}`;
  const returnTo = year === undefined ? path : goalHref(year);
  const invalidMessage =
    metric === 'seconds'
      ? m.library_yearly_goal_audio_format()
      : metric === 'pages'
        ? m.library_yearly_goal_invalid_pages()
        : m.library_yearly_goal_invalid_target();
  const [loaded, setLoaded] = useState<Loaded>(() =>
    api && sessionState === 'signed-in' && viewerSubject ? { state: 'loading' } : { state: 'unavailable' },
  );
  const [mode, setMode] = useState<'view' | 'edit' | 'clear'>('view');
  const [draft, setDraft] = useState('');
  const [invalidTarget, setInvalidTarget] = useState(false);
  const [pending, setPending] = useState<PendingIntent>();
  const [operation, setOperation] = useState<Operation>(null);
  const [acknowledged, setAcknowledged] = useState<number | null>();
  const [reviewReason, setReviewReason] = useState<ReviewReason>();
  const generation = useRef(0);
  const inFlight = useRef(false);
  const unresolved = useRef<PendingIntent | undefined>(undefined);
  const focusRevision = useRef(0);
  const applyingFocus = useRef(false);
  const focusRequest = useRef<FocusRequest | undefined>(undefined);
  const editInputRef = useRef<HTMLInputElement>(null);
  const editActionRef = useRef<HTMLButtonElement>(null);
  const clearActionRef = useRef<HTMLButtonElement>(null);
  const clearConfirmRef = useRef<HTMLButtonElement>(null);
  const targetResultRef = useRef<HTMLParagraphElement>(null);
  const retryExactRef = useRef<HTMLButtonElement>(null);
  const readbackRetryRef = useRef<HTMLButtonElement>(null);
  const resultStatusRef = useRef<HTMLParagraphElement>(null);
  const [focusSequence, setFocusSequence] = useState(0);
  const live = api?.current ?? (() => api !== undefined);

  function requestFocus(destination: FocusDestination) {
    if (!api || !live()) return;
    focusRequest.current = {
      destination,
      revision: focusRevision.current,
      generation: generation.current,
      year,
      viewerSubject,
      api,
    };
    setFocusSequence((sequence) => sequence + 1);
  }

  function resultFocusTarget(): HTMLElement | null | 'wait' {
    if (busy || loaded.state === 'loading') return 'wait';
    if (operation === 'uncertain') return retryExactRef.current;
    if (operation === 'review') {
      if (mode === 'edit') return editInputRef.current;
      if (mode === 'clear') return clearConfirmRef.current;
    }
    if (operation === 'denied') return resultStatusRef.current;
    if (operation === 'unavailable') return readbackRetryRef.current ?? resultStatusRef.current;
    if (loaded.state === 'ready') return targetResultRef.current;
    return resultStatusRef.current;
  }

  function focusTarget(destination: FocusDestination): HTMLElement | null | 'wait' {
    if (destination === 'edit-input') return editInputRef.current;
    if (destination === 'edit-action') return editActionRef.current;
    if (destination === 'clear-action') return clearActionRef.current;
    if (destination === 'clear-confirm') return clearConfirmRef.current;
    return resultFocusTarget();
  }

  useEffect(() => {
    const onFocusIn = () => {
      if (!applyingFocus.current) {
        focusRevision.current += 1;
        focusRequest.current = undefined;
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  useFocusEffect(() => {
    const request = focusRequest.current;
    if (!request) return;
    if (
      request.revision !== focusRevision.current ||
      request.generation !== generation.current ||
      request.year !== year ||
      request.viewerSubject !== viewerSubject ||
      request.api !== api ||
      !live()
    ) {
      focusRequest.current = undefined;
      return;
    }
    const target = focusTarget(request.destination);
    if (target === 'wait') return;
    focusRequest.current = undefined;
    if (!target?.isConnected) return;
    applyingFocus.current = true;
    try {
      target.focus();
    } finally {
      applyingFocus.current = false;
    }
  }, [focusSequence, loaded, mode, operation, year, viewerSubject, api]);

  useEffect(() => {
    const current = ++generation.current;
    if (year === undefined || sessionState !== 'signed-in' || !viewerSubject || !api || !live()) {
      setLoaded({ state: 'unavailable' });
    } else {
      inFlight.current = true;
      void readCurrent(api, year, metric).then((result) => {
        if (generation.current !== current || !live()) return;
        inFlight.current = false;
        setLoaded(result);
      });
    }
    return () => {
      if (generation.current === current) generation.current += 1;
      unresolved.current = undefined;
      focusRequest.current = undefined;
    };
  }, [api, sessionState, viewerSubject, year, metric]);

  const snapshot = loaded.state === 'ready' ? loaded.value : undefined;
  const busy = operation === 'sending' || operation === 'refreshing';

  useLoadingFeedback(operation === 'refreshing');

  async function refreshCurrent(purpose: 'manual' | 'readback', afterWrite?: ReviewReason) {
    if (!api || year === undefined || !live() || inFlight.current || unresolved.current) return;
    if (!afterWrite) requestFocus('result');
    inFlight.current = true;
    const current = generation.current;
    setOperation('refreshing');
    if (purpose !== 'manual' || metric !== YEARLY_COMPLETION_GOAL_METRIC) setLoaded({ state: 'loading' });
    const result = await readCurrent(api, year, metric);
    if (generation.current !== current || !live()) return;
    inFlight.current = false;
    setLoaded(result);
    if (result.state === 'denied' || result.state === 'retired') {
      setOperation(null);
      return;
    }
    if (result.state !== 'ready') {
      setOperation('unavailable');
      return;
    }
    const target = result.value.target;
    const canReview =
      afterWrite !== 'erased' &&
      target.state !== 'unavailable' &&
      ((mode === 'edit' && result.value.viewer.actions.editTarget.allowed) ||
        (mode === 'clear' && target.state === 'set' && result.value.viewer.actions.clearTarget.allowed));
    if (!canReview) setMode('view');
    setOperation(canReview ? 'review' : null);
  }

  async function send(intent: PendingIntent) {
    if (!api || !live() || inFlight.current) return;
    inFlight.current = true;
    const current = generation.current;
    setOperation('sending');
    let result: YearlyGoalWriteResult;
    try {
      result = await intent.sender(intent.command);
    } catch {
      result = { state: 'uncertain' };
    }
    if (generation.current !== current || !live()) return;
    if (result.state === 'applied') {
      unresolved.current = undefined;
      setPending(undefined);
      setMode('view');
      setAcknowledged(intent.command.target);
      setLoaded({ state: 'loading' });
      setOperation('refreshing');
      if (year === undefined) return;
      const readback = await readCurrent(api, year, metric);
      if (generation.current !== current || !live()) return;
      inFlight.current = false;
      setLoaded(readback);
      setOperation(readback.state === 'unavailable' ? 'unavailable' : null);
      return;
    }
    inFlight.current = false;
    setLoaded({ state: result.state === 'denied' ? 'denied' : result.state === 'retired' ? 'retired' : 'unavailable' });
    if (result.state === 'uncertain') {
      unresolved.current = intent;
      setPending(intent);
      setOperation('uncertain');
      return;
    }
    unresolved.current = undefined;
    setPending(undefined);
    if (
      result.state === 'stale' ||
      result.state === 'invalid' ||
      result.state === 'key-conflict' ||
      result.state === 'erased'
    ) {
      // Resolve the current revision without resubmitting the proposal or recapturing moved focus.
      setReviewReason(result.state);
      if (result.state === 'erased') setMode('view');
      await refreshCurrent('readback', result.state);
      return;
    }
    setOperation(result.state === 'retired' ? null : result.state);
  }

  function commandFor(target: number | null) {
    if (
      !api ||
      !live() ||
      inFlight.current ||
      unresolved.current ||
      !snapshot ||
      year === undefined ||
      snapshot.target.state === 'unavailable' ||
      (target !== null && !snapshot.viewer.actions.editTarget.allowed)
    )
      return;
    if (target === null && (snapshot.target.state !== 'set' || !snapshot.viewer.actions.clearTarget.allowed)) return;
    const command: YearlyGoalCommand = Object.freeze({
      year,
      metric,
      target,
      expectedRevision: snapshot.target.revision,
      idempotencyKey: crypto.randomUUID(),
    });
    const intent = { command, sender: api.write.bind(api) };
    unresolved.current = intent;
    setAcknowledged(undefined);
    setReviewReason(undefined);
    requestFocus('result');
    void send(intent);
  }

  function submitTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!live() || inFlight.current || unresolved.current) return;
    const target = parseGoalTarget(metric, draft);
    if (target === undefined) {
      requestFocus('edit-input');
      setInvalidTarget(true);
      return;
    }
    setInvalidTarget(false);
    commandFor(target);
  }

  function beginEdit() {
    if (!snapshot || !live() || inFlight.current || unresolved.current) return;
    setAcknowledged(undefined);
    setReviewReason(undefined);
    setDraft(snapshot.target.state === 'set' ? formatGoalTarget(metric, snapshot.target.target) : '');
    setOperation(null);
    setInvalidTarget(false);
    requestFocus('edit-input');
    setMode('edit');
  }

  function cancel() {
    if (!live() || inFlight.current || unresolved.current) return;
    setReviewReason(undefined);
    setOperation(null);
    requestFocus(mode === 'edit' ? 'edit-action' : 'clear-action');
    setMode('view');
  }

  function beginClear() {
    if (!live() || inFlight.current || unresolved.current) return;
    setAcknowledged(undefined);
    setReviewReason(undefined);
    requestFocus('clear-confirm');
    setMode('clear');
  }

  const retryExact = () => {
    if (pending && unresolved.current === pending) {
      requestFocus('result');
      void send(pending);
    }
  };

  return (
    <PageContent className="@container/goals mx-auto w-full min-w-0 max-w-6xl space-y-4 [overflow-wrap:anywhere]">
      <ActivityNavigation active="goals" year={year} currentHref={returnTo} />
      <header className="space-y-3">
        <StatisticsHeading active="goals" year={year} />
        {year !== undefined ? (
          <LibraryKinds label={m.library_yearly_goal_title()}>
            {YEARLY_GOAL_METRICS.map((value) => (
              <a
                key={value}
                className={libraryKindLink}
                aria-current={value === metric ? 'page' : undefined}
                href={goalHref(year, value)}
              >
                {goalLabel(value)}
              </a>
            ))}
          </LibraryKinds>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {metric === YEARLY_COMPLETION_GOAL_METRIC
            ? m.library_yearly_goal_metric()
            : m.library_yearly_goal_book_coverage()}
        </p>
      </header>
      <div className="flex flex-wrap items-end justify-between gap-x-6">
        <form action={path} method="get" className="flex flex-wrap items-end gap-3">
          {metric === YEARLY_COMPLETION_GOAL_METRIC ? null : <input type="hidden" name="metric" value={metric} />}
          <div className="grid gap-2">
            <label htmlFor="yearly-goal-year">{m.library_diary_year_select()}</label>
            <Input
              key={year ?? 'invalid'}
              id="yearly-goal-year"
              name="year"
              type="number"
              inputMode="numeric"
              min="1"
              max="9999"
              step="1"
              required
              defaultValue={year}
              aria-invalid={year === undefined || undefined}
              aria-describedby={year === undefined ? 'yearly-goal-year-error' : undefined}
              className="w-28"
            />
          </div>
          <Button variant="outline" type="submit" className={actionClass}>
            {m.library_diary_year_show()}
          </Button>
        </form>
        {year !== undefined ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label={m.library_diary_period_navigation()} className="flex flex-wrap gap-3">
              {year > 1 ? (
                <a href={goalHref(year - 1)} className={control}>
                  {m.library_yearly_goal_previous()}
                </a>
              ) : null}
              {year < 9999 ? (
                <a href={goalHref(year + 1)} className={control}>
                  {m.library_yearly_goal_next()}
                </a>
              ) : null}
            </nav>
          </div>
        ) : null}
      </div>
      {year === undefined ? (
        <p id="yearly-goal-year-error" role="alert">
          {m.library_yearly_goal_invalid_year()}
        </p>
      ) : (
        <>
          {sessionState === 'signed-out' ? (
            <p role="status">{m.library_yearly_goal_signed_out()}</p>
          ) : sessionState === 'unknown' ? (
            <p role="status">{m.library_yearly_goal_checking_session()}</p>
          ) : sessionState === 'unavailable' ? (
            <p role="status">{m.shell_account_unavailable()}</p>
          ) : null}
          {sessionState === 'signed-out' ? (
            <a href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`} className={control}>
              {m.account_sign_in()}
            </a>
          ) : null}
          <div
            hidden={sessionState !== 'signed-in'}
            className="grid min-w-0 items-start gap-6 border-t pt-5 @min-[52rem]/goals:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <section aria-labelledby="yearly-goal-target" className="min-w-0 space-y-4">
              <h2 id="yearly-goal-target" className="text-lg font-semibold">
                {m.library_yearly_goal_target()} · {year}
              </h2>
              {acknowledged !== undefined ? (
                <div role="status" className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                  <span>{acknowledged === null ? m.library_yearly_goal_cleared() : m.library_yearly_goal_saved()}</span>
                  {acknowledged !== null && loaded.state === 'unavailable' ? (
                    <strong className="ms-2 tabular-nums">{formatGoalTarget(metric, acknowledged)}</strong>
                  ) : null}
                </div>
              ) : null}
              {sessionState === 'signed-in' && loaded.state === 'loading' ? (
                <p role="status">{m.library_yearly_goal_loading()}</p>
              ) : null}
              {sessionState === 'signed-in' && loaded.state === 'denied' ? (
                <p ref={resultStatusRef} role="status" tabIndex={-1} className={focusIndicator}>
                  {m.ctxw_denied()}
                </p>
              ) : null}
              {sessionState === 'signed-in' && loaded.state === 'retired' ? (
                <p ref={resultStatusRef} role="status" tabIndex={-1} className={focusIndicator}>
                  {m.library_yearly_goal_signed_out()}
                </p>
              ) : null}
              {sessionState === 'signed-in' &&
              loaded.state === 'unavailable' &&
              (operation === null || operation === 'unavailable') ? (
                <>
                  <p ref={resultStatusRef} role="status" tabIndex={-1} className={focusIndicator}>
                    {acknowledged !== undefined
                      ? m.library_yearly_goal_refresh_failed()
                      : m.library_yearly_goal_unavailable()}
                  </p>
                  {api && operation === null ? (
                    <Button
                      variant="outline"
                      type="button"
                      className={actionClass}
                      disabled={busy}
                      onClick={() => void refreshCurrent('manual')}
                    >
                      {m.library_yearly_goal_refresh()}
                    </Button>
                  ) : null}
                </>
              ) : null}
              {snapshot ? (
                <>
                  {snapshot.target.state === 'unavailable' ? (
                    <p role="status">{m.library_yearly_goal_target_unavailable()}</p>
                  ) : snapshot.target.state === 'none' ? (
                    <p ref={targetResultRef} tabIndex={-1} className={focusIndicator}>
                      {m.library_yearly_goal_target_none()}
                    </p>
                  ) : (
                    <div>
                      <p
                        ref={targetResultRef}
                        tabIndex={-1}
                        className={`text-4xl font-semibold tabular-nums tracking-tight ${focusIndicator}`}
                      >
                        {formatGoalTarget(metric, snapshot.target.target)}
                      </p>
                      {metric !== YEARLY_COMPLETION_GOAL_METRIC ? (
                        <p className="text-sm text-muted-foreground">{goalLabel(metric)}</p>
                      ) : null}
                      {snapshot.progress.state === 'available' ? (
                        <div className="my-3 text-sm font-medium">
                          <ProgressRow
                            value={Math.min(
                              1,
                              Number(snapshot.progress.summary.completedOccurrences) / snapshot.target.target,
                            )}
                            label={m.rw_progress_goal_tally({
                              completed: snapshot.progress.summary.completedOccurrences,
                              target: snapshot.target.target,
                            })}
                          />
                        </div>
                      ) : null}
                    </div>
                  )}
                  {snapshot.target.state !== 'unavailable' ? (
                    <ResourceDetails label={m.library_insights_exact_details()} className="text-sm">
                      <p>
                        {snapshot.target.revision === null
                          ? m.library_yearly_goal_never_set()
                          : m.library_yearly_goal_target_revision({ revision: snapshot.target.revision })}
                      </p>
                    </ResourceDetails>
                  ) : null}
                  {(snapshot.viewer.actions.editTarget.allowed || snapshot.viewer.actions.clearTarget.allowed) &&
                  snapshot.target.state !== 'unavailable' ? (
                    mode === 'edit' && snapshot.viewer.actions.editTarget.allowed ? (
                      <form className="grid max-w-sm gap-3" onSubmit={submitTarget}>
                        <label htmlFor="yearly-goal-target-value">{m.library_yearly_goal_target()}</label>
                        <Input
                          ref={editInputRef}
                          id="yearly-goal-target-value"
                          type="text"
                          inputMode={metric === 'seconds' ? 'text' : 'numeric'}
                          maxLength={32}
                          value={draft}
                          onChange={(event) => {
                            setDraft(event.currentTarget.value);
                            if (invalidTarget) setInvalidTarget(false);
                            if (reviewReason === 'invalid') setReviewReason(undefined);
                          }}
                          aria-invalid={invalidTarget || undefined}
                          aria-describedby={
                            invalidTarget || metric === 'seconds' ? 'yearly-goal-target-format' : undefined
                          }
                        />
                        {invalidTarget || metric === 'seconds' ? (
                          <p
                            id="yearly-goal-target-format"
                            className="text-sm"
                            role={invalidTarget ? 'alert' : undefined}
                          >
                            {invalidMessage}
                          </p>
                        ) : null}
                        {operation === 'review' ? <p role="status">{m.library_yearly_goal_review()}</p> : null}
                        <div className="flex flex-wrap gap-3">
                          <Button type="submit" className={actionClass} disabled={busy}>
                            {m.library_yearly_goal_save()}
                          </Button>
                          <Button
                            variant="outline"
                            type="button"
                            className={actionClass}
                            disabled={busy}
                            onClick={cancel}
                          >
                            {m.library_yearly_goal_cancel()}
                          </Button>
                        </div>
                      </form>
                    ) : mode === 'clear' ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="w-full">{m.library_yearly_goal_clear_review({ year })}</p>
                        {snapshot.target.state === 'set' && snapshot.viewer.actions.clearTarget.allowed ? (
                          <Button
                            variant="outline"
                            ref={clearConfirmRef}
                            type="button"
                            className={actionClass}
                            disabled={busy}
                            onClick={() => commandFor(null)}
                          >
                            {m.library_yearly_goal_clear()}
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          type="button"
                          className={actionClass}
                          disabled={busy}
                          onClick={cancel}
                        >
                          {m.library_yearly_goal_cancel()}
                        </Button>
                        {operation === 'review' ? <p role="status">{m.library_yearly_goal_review()}</p> : null}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-3">
                        {snapshot.viewer.actions.editTarget.allowed ? (
                          <Button
                            ref={editActionRef}
                            type="button"
                            className={actionClass}
                            disabled={busy}
                            onClick={beginEdit}
                          >
                            {m.library_yearly_goal_edit()}
                          </Button>
                        ) : null}
                        {snapshot.target.state === 'set' && snapshot.viewer.actions.clearTarget.allowed ? (
                          <Button
                            variant="outline"
                            ref={clearActionRef}
                            type="button"
                            className={actionClass}
                            disabled={busy}
                            onClick={beginClear}
                          >
                            {m.library_yearly_goal_clear()}
                          </Button>
                        ) : null}
                      </div>
                    )
                  ) : null}
                </>
              ) : null}
              {busy && loaded.state !== 'loading' ? <p role="status">{m.library_yearly_goal_loading()}</p> : null}
              {reviewReason && loaded.state !== 'denied' && loaded.state !== 'retired' ? (
                <p role={reviewReason === 'erased' ? 'status' : 'alert'}>
                  {reviewReason === 'key-conflict'
                    ? m.library_yearly_goal_key_conflict()
                    : reviewReason === 'erased'
                      ? m.library_yearly_goal_receipt_erased()
                      : reviewReason === 'invalid'
                        ? invalidMessage
                        : m.library_yearly_goal_stale()}
                </p>
              ) : null}
              {operation === 'uncertain' ? (
                <div className="space-y-3" role="alert">
                  <p>{m.library_yearly_goal_uncertain()}</p>
                  <Button
                    variant="outline"
                    ref={retryExactRef}
                    type="button"
                    className={actionClass}
                    onClick={retryExact}
                  >
                    {m.library_yearly_goal_retry_exact()}
                  </Button>
                </div>
              ) : null}
              {operation === 'unavailable' ? (
                <Button
                  variant="outline"
                  ref={readbackRetryRef}
                  type="button"
                  className={actionClass}
                  onClick={() => void refreshCurrent('readback')}
                >
                  {m.library_yearly_goal_refresh()}
                </Button>
              ) : null}
            </section>
            {snapshot && viewerSubject ? (
              <section
                aria-labelledby="yearly-goal-progress"
                className="min-w-0 space-y-4 border-t pt-5 @min-[52rem]/goals:border-s @min-[52rem]/goals:border-t-0 @min-[52rem]/goals:ps-6 @min-[52rem]/goals:pt-0"
              >
                <h2 id="yearly-goal-progress" className="text-lg font-semibold">
                  {metric === YEARLY_COMPLETION_GOAL_METRIC
                    ? m.library_diary_year_heading({ year })
                    : m.library_progress_heading()}
                </h2>
                {metric !== YEARLY_COMPLETION_GOAL_METRIC ? (
                  <ReadingGoalProgress
                    viewer={viewerSubject}
                    year={year}
                    metric={metric}
                    target={snapshot.target.state === 'set' ? snapshot.target.target : null}
                    current={live}
                    {...(reader ? { reader } : {})}
                  />
                ) : snapshot.progress.state === 'available' ? (
                  <SummaryView year={year} returnTo={returnTo} summary={snapshot.progress.summary} />
                ) : (
                  <p role="status">{m.library_diary_year_unavailable()}</p>
                )}
                <Button
                  variant="outline"
                  type="button"
                  className={actionClass}
                  disabled={busy}
                  onClick={() => void refreshCurrent('manual')}
                >
                  {m.library_yearly_goal_refresh()}
                </Button>
              </section>
            ) : null}
          </div>
        </>
      )}
    </PageContent>
  );
}

function SummaryView({ year, returnTo, summary }: { year: number; returnTo: string; summary: ReportedYearSummary }) {
  const presentation = reportPresentation(summary, summary, getLocale());
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 items-end gap-3 [&_dt]:text-muted-foreground">
        <div>
          <dt className="text-sm">{m.library_diary_completed()}</dt>
          <dd className="break-all text-2xl font-semibold tabular-nums">{summary.completedOccurrences}</dd>
        </div>
        <div>
          <dt className="text-sm">{m.library_diary_distinct_subjects()}</dt>
          <dd className="break-all text-xl font-semibold tabular-nums">{summary.distinctCompletedSubjects}</dd>
        </div>
        <div>
          <dt className="text-sm">{m.library_diary_repeats()}</dt>
          <dd className="break-all text-xl font-semibold tabular-nums">{summary.repeatOccurrences}</dd>
        </div>
      </dl>
      <UndatedLink count={summary.coverage.completedOccurrencesWithMissingFinish} returnTo={returnTo} />
      <ReportedMonths
        summary={summary}
        unallocated={m.library_diary_year_unallocated()}
        link={(month, label) => (
          <a className={monthLink} href={`/${getLocale()}${diaryReturnContext({ year, month, returnTo })}`}>
            {label}
          </a>
        )}
      />
      <details className="space-y-2">
        <LibraryDisclosureSummary className="text-sm font-medium">
          {m.rw_progress_about_counts()}
        </LibraryDisclosureSummary>
        <p className="text-sm">{m.library_yearly_goal_coverage()}</p>
        <p className="text-sm">{presentation.finishPrecision?.value}</p>
        <p className="text-sm">
          {presentation.unknownProfile.label}: {presentation.unknownProfile.value}
        </p>
        <p className="text-sm">{presentation.ownerCoverage}</p>
        <p className="text-sm text-muted-foreground">
          {presentation.snapshot.label} · <bdi dir="ltr">{presentation.snapshot.revision}</bdi>
        </p>
      </details>
    </div>
  );
}

/** A change of year, metric or viewer retires private drafts and in-flight callbacks. */
export function YearlyGoalPage({
  year,
  metric = YEARLY_COMPLETION_GOAL_METRIC,
  reader,
  sessionState,
  viewerSubject = null,
  api,
}: {
  year?: number | undefined;
  metric?: YearlyGoalMetric | undefined;
  reader?: ReadingReportReader | undefined;
  sessionState: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  viewerSubject?: string | null;
  api?: YearlyGoalPageApi | undefined;
}) {
  const source = useRef({ api, version: 0 });
  if (source.current.api !== api) source.current = { api, version: source.current.version + 1 };
  const key = `${getLocale()}:${metric}:${year ?? 'invalid'}:${viewerSubject ?? 'no-viewer'}:${sessionState}:${source.current.version}`;
  return (
    <YearlyGoalScreen
      key={key}
      year={year}
      metric={metric}
      reader={reader}
      sessionState={sessionState}
      viewerSubject={viewerSubject}
      api={api}
    />
  );
}
