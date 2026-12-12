import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ProgressRow } from '@rezics/ui/progress-row';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { PageHeading } from '../shell/page-heading';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { diaryReturnContext } from './private-diary/address';
import { ReportedMonths, monthLink } from './reported-months';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { ReportedYearSummary } from './private-diary/native';
import type { NativeYearlyGoal } from './yearly-goal-native';

const control = buttonVariants({
  variant: 'link',
  className: 'h-auto min-h-11 px-0 max-w-full whitespace-normal text-start wrap-anywhere',
});
const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';
const focusIndicator = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const useFocusEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

export type YearlyGoalSnapshot = NativeYearlyGoal;

export type YearlyGoalReadResult =
  | { state: 'ready'; value: YearlyGoalSnapshot }
  | { state: 'denied' | 'retired' | 'unavailable' };

/** The UI hands this exact command to its server adapter; the key is sent as the native header. */
export type YearlyGoalCommand = Readonly<{
  year: number;
  metric: 'completed_consumption_occurrences';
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
type Operation =
  | null
  | 'sending'
  | 'refreshing'
  | 'review'
  | Exclude<YearlyGoalWriteResult['state'], 'applied' | 'retired'>;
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

async function readCurrent(api: YearlyGoalPageApi, year: number): Promise<YearlyGoalReadResult> {
  try {
    return await api.read(year);
  } catch {
    return { state: 'unavailable' };
  }
}

function YearlyGoalScreen({
  year,
  sessionState,
  viewerSubject,
  api,
}: {
  year?: number | undefined;
  sessionState: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  viewerSubject: string | null;
  api?: YearlyGoalPageApi | undefined;
}) {
  const locale = getLocale();
  const path = `/${locale}/library/goals`;
  const returnTo = `${path}${year === undefined ? '' : `?year=${year}`}`;
  const [loaded, setLoaded] = useState<Loaded>(() =>
    api && sessionState === 'signed-in' && viewerSubject ? { state: 'loading' } : { state: 'unavailable' },
  );
  const [mode, setMode] = useState<'view' | 'edit' | 'clear'>('view');
  const [draft, setDraft] = useState('');
  const [invalidTarget, setInvalidTarget] = useState(false);
  const [pending, setPending] = useState<PendingIntent>();
  const [operation, setOperation] = useState<Operation>(null);
  const [acknowledged, setAcknowledged] = useState(false);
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
  const refreshActionRef = useRef<HTMLButtonElement>(null);
  const retryExactRef = useRef<HTMLButtonElement>(null);
  const readbackRetryRef = useRef<HTMLButtonElement>(null);
  const resultStatusRef = useRef<HTMLParagraphElement>(null);
  const [focusSequence, setFocusSequence] = useState(0);
  const live = () => api !== undefined && (api.current?.() ?? true);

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
    if (operation === 'stale') return refreshActionRef.current;
    if (operation === 'review') {
      if (mode === 'edit') return editInputRef.current;
      if (mode === 'clear') return clearConfirmRef.current;
    }
    if (operation === 'denied') return resultStatusRef.current;
    if (operation === 'invalid') return readbackRetryRef.current ?? resultStatusRef.current;
    if (operation === 'unavailable' || operation === 'key-conflict' || operation === 'erased')
      return readbackRetryRef.current ?? resultStatusRef.current;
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
      void readCurrent(api, year).then((result) => {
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
  }, [api, sessionState, viewerSubject, year]);

  const snapshot = loaded.state === 'ready' ? loaded.value : undefined;
  const busy = operation === 'sending' || operation === 'refreshing';

  useLoadingFeedback(operation === 'refreshing');

  async function refreshCurrent(purpose: 'conflict' | 'manual' | 'readback') {
    if (!api || year === undefined || !live() || inFlight.current || unresolved.current) return;
    requestFocus('result');
    inFlight.current = true;
    const current = generation.current;
    setOperation('refreshing');
    if (purpose !== 'manual') setLoaded({ state: 'loading' });
    const result = await readCurrent(api, year);
    if (generation.current !== current || !live()) return;
    inFlight.current = false;
    setLoaded(result);
    setOperation(
      result.state === 'ready'
        ? purpose === 'conflict' || mode !== 'view'
          ? 'review'
          : null
        : purpose === 'conflict'
          ? 'stale'
          : 'unavailable',
    );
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
      setAcknowledged(true);
      setLoaded({ state: 'loading' });
      setOperation('refreshing');
      if (year === undefined) return;
      const readback = await readCurrent(api, year);
      if (generation.current !== current || !live()) return;
      inFlight.current = false;
      setLoaded(readback);
      setOperation(readback.state === 'ready' ? null : 'unavailable');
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
      metric: 'completed_consumption_occurrences',
      target,
      expectedRevision: snapshot.target.revision,
      idempotencyKey: crypto.randomUUID(),
    });
    const intent = { command, sender: api.write.bind(api) };
    unresolved.current = intent;
    setAcknowledged(false);
    requestFocus('result');
    void send(intent);
  }

  function submitTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!live() || inFlight.current || unresolved.current) return;
    if (!/^[0-9]+$/.test(draft)) {
      requestFocus('edit-input');
      setInvalidTarget(true);
      return;
    }
    const target = Number(draft);
    if (!Number.isSafeInteger(target) || target < 1 || target > 1000) {
      requestFocus('edit-input');
      setInvalidTarget(true);
      return;
    }
    setInvalidTarget(false);
    commandFor(target);
  }

  function beginEdit() {
    if (!snapshot || !live() || inFlight.current || unresolved.current) return;
    setDraft(snapshot.target.state === 'set' ? String(snapshot.target.target) : '');
    setOperation(null);
    setInvalidTarget(false);
    requestFocus('edit-input');
    setMode('edit');
  }

  function cancel() {
    if (!live() || inFlight.current || unresolved.current) return;
    requestFocus(mode === 'edit' ? 'edit-action' : 'clear-action');
    setMode('view');
  }

  function beginClear() {
    if (!live() || inFlight.current || unresolved.current) return;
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
    <main className="@container/goals mx-auto w-full min-w-0 max-w-6xl space-y-5 px-4 py-6 [overflow-wrap:anywhere]">
      <nav aria-label={m.library_nav_sidebar_label()} className="flex flex-wrap gap-x-5">
        <a href={`/${locale}/library`} className={control}>
          {m.library_nav_tracked_entries()}
        </a>
        {year !== undefined ? (
          <>
            <a href={`/${locale}${diaryReturnContext({ year, returnTo })}`} className={control}>
              {m.library_diary_nav()}
            </a>
            <a href={`/${locale}/library/insights?year=${year}`} className={control}>
              {m.library_insights_title()}
            </a>
          </>
        ) : null}
      </nav>
      <header className="space-y-3">
        <PageHeading>{m.library_yearly_goal_title()}</PageHeading>
        <p className="text-sm text-muted-foreground">{m.library_yearly_goal_metric()}</p>
      </header>
      <div className="flex flex-wrap items-end justify-between gap-x-6">
        <form action={path} method="get" className="flex flex-wrap items-end gap-3">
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
              className="min-h-11 w-28"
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
                <a href={`${path}?year=${year - 1}`} className={control}>
                  {m.library_yearly_goal_previous()}
                </a>
              ) : null}
              {year < 9999 ? (
                <a href={`${path}?year=${year + 1}`} className={control}>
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
          <div className="grid min-w-0 items-start gap-6 border-t pt-5 @min-[52rem]/goals:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <section aria-labelledby="yearly-goal-target" className="min-w-0 space-y-4">
              <h2 id="yearly-goal-target" className="text-lg font-semibold">
                {m.library_yearly_goal_target()}
              </h2>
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
              {sessionState === 'signed-in' && loaded.state === 'unavailable' ? (
                <>
                  <p ref={resultStatusRef} role="status" tabIndex={-1} className={focusIndicator}>
                    {m.library_yearly_goal_unavailable()}
                  </p>
                  {api && operation === null ? (
                    <Button
                      variant="outline"
                      type="button"
                      className={actionClass}
                      disabled={busy}
                      onClick={() => void refreshCurrent('manual')}
                    >
                      {m.library_selection_retry()}
                    </Button>
                  ) : null}
                </>
              ) : null}
              {snapshot ? (
                <>
                  {snapshot.target.state === 'unavailable' ? (
                    <p role="status">{m.library_yearly_goal_target_unavailable()}</p>
                  ) : snapshot.target.state === 'none' ? (
                    <div>
                      <p ref={targetResultRef} tabIndex={-1} className={focusIndicator}>
                        {m.library_yearly_goal_target_none()}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {snapshot.target.revision === null
                          ? m.library_yearly_goal_never_set()
                          : m.library_yearly_goal_target_revision({ revision: snapshot.target.revision })}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p
                        ref={targetResultRef}
                        tabIndex={-1}
                        className={`text-4xl font-semibold tabular-nums tracking-tight ${focusIndicator}`}
                      >
                        {snapshot.target.target}
                      </p>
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
                      <p className="text-sm text-muted-foreground">
                        {m.library_yearly_goal_target_revision({ revision: snapshot.target.revision })}
                      </p>
                    </div>
                  )}
                  {(snapshot.viewer.actions.editTarget.allowed || snapshot.viewer.actions.clearTarget.allowed) &&
                  snapshot.target.state !== 'unavailable' ? (
                    mode === 'edit' && snapshot.viewer.actions.editTarget.allowed ? (
                      <form className="grid max-w-sm gap-3" onSubmit={submitTarget}>
                        <label htmlFor="yearly-goal-target-value">{m.library_yearly_goal_target()}</label>
                        <Input
                          ref={editInputRef}
                          id="yearly-goal-target-value"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          minLength={1}
                          maxLength={4}
                          value={draft}
                          onChange={(event) => {
                            setDraft(event.currentTarget.value);
                            if (invalidTarget) setInvalidTarget(false);
                          }}
                          aria-invalid={invalidTarget || undefined}
                          aria-describedby={invalidTarget ? 'yearly-goal-target-error' : undefined}
                        />
                        {invalidTarget ? (
                          <p id="yearly-goal-target-error" role="alert">
                            {m.library_yearly_goal_invalid_target()}
                          </p>
                        ) : null}
                        {operation === 'stale' ? <p role="alert">{m.library_yearly_goal_stale()}</p> : null}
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
                        ) : (
                          <p role="status">{m.library_yearly_goal_target_none()}</p>
                        )}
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
              {operation === 'sending' || operation === 'refreshing' ? (
                <p role="status">{m.library_yearly_goal_loading()}</p>
              ) : null}
              {acknowledged ? <p role="status">{m.library_yearly_goal_saved()}</p> : null}
              {operation === 'key-conflict' ? <p role="alert">{m.library_yearly_goal_key_conflict()}</p> : null}
              {operation === 'erased' ? <p role="status">{m.library_yearly_goal_receipt_erased()}</p> : null}
              {operation === 'invalid' ? <p role="alert">{m.library_yearly_goal_invalid_target()}</p> : null}
              {operation === 'stale' ? (
                <div className="space-y-3" role="alert">
                  <p>{m.library_yearly_goal_stale()}</p>
                  <Button
                    variant="outline"
                    ref={refreshActionRef}
                    type="button"
                    className={actionClass}
                    onClick={() => void refreshCurrent('conflict')}
                  >
                    {m.library_yearly_goal_refresh()}
                  </Button>
                </div>
              ) : null}
              {operation === 'review' ? (
                <Button
                  variant="outline"
                  ref={refreshActionRef}
                  type="button"
                  className={actionClass}
                  onClick={() => void refreshCurrent('conflict')}
                >
                  {m.library_yearly_goal_refresh()}
                </Button>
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
              {operation === 'denied' ? <p role="alert">{m.ctxw_denied()}</p> : null}
              {['unavailable', 'key-conflict', 'erased', 'invalid'].includes(operation ?? '') ? (
                <Button
                  variant="outline"
                  ref={readbackRetryRef}
                  type="button"
                  className={actionClass}
                  onClick={() => void refreshCurrent('readback')}
                >
                  {m.library_selection_retry()}
                </Button>
              ) : null}
            </section>
            <section
              aria-labelledby="yearly-goal-progress"
              className="min-w-0 space-y-4 border-t pt-5 @min-[52rem]/goals:border-s @min-[52rem]/goals:border-t-0 @min-[52rem]/goals:ps-6 @min-[52rem]/goals:pt-0"
            >
              <h2 id="yearly-goal-progress" className="text-lg font-semibold">
                {m.library_diary_year_heading({ year })}
              </h2>
              {snapshot?.progress.state === 'available' ? (
                <SummaryView year={year} returnTo={returnTo} summary={snapshot.progress.summary} />
              ) : snapshot?.progress.state === 'unavailable' ? (
                <p role="status">{m.library_diary_year_unavailable()}</p>
              ) : loaded.state === 'loading' ? (
                <p role="status">{m.library_yearly_goal_loading()}</p>
              ) : (
                <p role="status">{m.library_yearly_goal_unavailable()}</p>
              )}
              <p className="text-sm text-muted-foreground">{m.library_yearly_goal_coverage()}</p>
              {snapshot && !pending ? (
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
            </section>
          </div>
        </>
      )}
    </main>
  );
}

function SummaryView({ year, returnTo, summary }: { year: number; returnTo: string; summary: ReportedYearSummary }) {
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
        <p className="text-sm">{m.library_diary_year_precision_counts(summary.finishPrecision)}</p>
        <p className="text-sm">
          {m.library_diary_coverage({
            native: summary.coverage.nativeSessions,
            other: summary.coverage.otherHistory,
            meaning: summary.coverage.unitMeaning,
            unknown: summary.completedOccurrencesWithUnknownProfile,
          })}
        </p>
        <p className="text-sm">
          {m.library_diary_year_coverage({
            initialized: summary.coverage.initializedSessions,
            retained: summary.coverage.retainedSessions,
            missing: summary.coverage.completedOccurrencesWithMissingFinish,
            unsupported: summary.coverage.completedOccurrencesWithUnsupportedFinish,
          })}
        </p>
        <p className="text-sm text-muted-foreground">
          {m.library_diary_currentness({ state: summary.currentness.state })} · {summary.currentness.revision}
        </p>
      </details>
    </div>
  );
}

/** A year/viewer keyed lifetime prevents retained private data and late async completions crossing owners. */
export function YearlyGoalPage({
  year,
  sessionState,
  viewerSubject = null,
  api,
}: {
  year?: number | undefined;
  sessionState: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  viewerSubject?: string | null;
  api?: YearlyGoalPageApi | undefined;
}) {
  const source = useRef({ api, version: 0 });
  if (source.current.api !== api) source.current = { api, version: source.current.version + 1 };
  const key = `${getLocale()}:${year ?? 'invalid'}:${viewerSubject ?? 'no-viewer'}:${sessionState}:${source.current.version}`;
  return <YearlyGoalScreen key={key} year={year} sessionState={sessionState} viewerSubject={viewerSubject} api={api} />;
}
