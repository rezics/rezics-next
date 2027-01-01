import { flushSync } from 'react-dom';
import { Link, useBlocker, useRouter } from '@tanstack/react-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MutableRefObject,
} from 'react';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { AuthDepartureDialog } from './auth-departure-dialog';
import { authLinkClass, AuthButton as Button } from './button';
import { AuthPage } from './frame';
import { ErrorAlert } from './alert';
import { m } from './paraglide/messages.js';
import { normalizeSignupHandle } from './signup';
import {
  clearRenameContinuation,
  createRenameAttempt,
  nativeRenameSource,
  readRenameContinuationState,
  renameContinuationPermits,
  saveRenameContinuation,
  sameRenameContinuation,
  type RenameAttempt,
  type RenameContinuation,
  type RenameRead,
  type RenameSource,
  type RenameTarget,
} from './account-rename';
import { recoverRenameAttempt, type RenameHistory } from './rename-recovery';
import { RenameRecoveryNotice } from './rename-recovery-view';

export function RenameAccountPage({ source = nativeRenameSource }: { source?: RenameSource } = {}) {
  const [review, setReview] = useState({ source, generation: 0 });
  const router = useRouter({ warn: false });
  const history = useRef<RenameHistory>('none');
  // A different native source starts a fresh review, including its busy gate and draft.
  if (review.source !== source) setReview({ source, generation: review.generation + 1 });
  useEffect(() => {
    const resume = (event: PageTransitionEvent) => {
      // The old document's pending work lost ownership at pagehide, even if the
      // browser later restores this page from its back/forward cache.
      if (event.persisted) setReview((previous) => ({ ...previous, generation: previous.generation + 1 }));
    };
    window.addEventListener('pageshow', resume);
    return () => window.removeEventListener('pageshow', resume);
  }, []);
  return router ? (
    <RoutedRenameReview key={review.generation} source={source} history={history} />
  ) : (
    <RenameReview key={review.generation} source={source} history={history} />
  );
}

type DepartureState = { protected: boolean; allow: boolean };
type DepartureBlocker =
  | { status: 'idle'; proceed: undefined; reset: undefined }
  | { status: 'blocked'; proceed: () => void; reset: () => void };

function RoutedRenameReview({ source, history }: { source: RenameSource; history: MutableRefObject<RenameHistory> }) {
  const departure = useRef<DepartureState>({ protected: false, allow: false });
  const blocker = useBlocker({
    shouldBlockFn: () => departure.current.protected && !departure.current.allow,
    enableBeforeUnload: () => departure.current.protected && !departure.current.allow,
    withResolver: true,
  }) as DepartureBlocker;
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const revoke = useCallback(() => {
    departure.current.protected = false;
    departure.current.allow = false;
    if (blockerRef.current.status === 'blocked') blockerRef.current.proceed();
  }, []);
  useLayoutEffect(
    () => () => {
      if (blockerRef.current.status === 'blocked') blockerRef.current.proceed();
    },
    [],
  );
  return <RenameReview source={source} history={history} departure={departure} blocker={blocker} revoke={revoke} />;
}

function RenameReview({
  source,
  history,
  departure,
  blocker,
  revoke,
}: {
  source: RenameSource;
  history: MutableRefObject<RenameHistory>;
  departure?: MutableRefObject<DepartureState>;
  blocker?: DepartureBlocker;
  revoke?: () => void;
}) {
  const [outcome, setOutcome] = useState<RenameHistory>(history.current);
  function remember(value: RenameHistory) {
    history.current = value;
    setOutcome(value);
  }
  const [current, setCurrent] = useState<RenameRead | null>(null);
  const [handle, setHandle] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [returned, setReturned] = useState(false);
  const [managementReturned, setManagementReturned] = useState(false);
  const [pending, setPending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState('');
  const [inputError, setInputError] = useState('');
  const [renamed, setRenamed] = useState('');
  const attempt = useRef<RenameAttempt | null>(null);
  const busy = useRef(false);
  const retainedCommand = useRef<RenameContinuation | null>(null);
  const storageRefused = useRef(false);
  const refuseStorage = useCallback(() => {
    storageRefused.current = true;
    if (attempt.current?.submitted) remember(attempt.current.acknowledged ? 'acknowledged' : 'unknown');
    if (attempt.current) delete attempt.current.reference;
    setCurrent({ kind: 'unavailable' });
    setHandle('');
    setConfirmed(false);
    setReturned(false);
    setManagementReturned(false);
    setRenamed('');
    setMessage('');
    setInputError('');
  }, [history]);
  function permitsCommand(expected: RenameContinuation | null = attempt.current): boolean {
    if (storageRefused.current || !renameContinuationPermits(expected ?? retainedCommand.current)) {
      refuseStorage();
      return false;
    }
    return true;
  }
  const alert = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const departureDialog = useRef<HTMLDivElement>(null);
  const focusAfterStay = useRef(false);
  const owner = useRef<(() => boolean) | null>(null);
  const retire = useRef<() => void>(() => {});
  const currentTarget = useRef<RenameTarget | null>(null);
  const reads = useRef<AbortController | null>(null);
  const focusHistory = useRef(false);
  const reviewFocus = useRef<HTMLDivElement>(null);
  const focusAfterRead = useRef(false);

  useLayoutEffect(() => {
    let active = true;
    const isCurrent = () => active;
    owner.current = isCurrent;
    busy.current = false;
    const saved = readRenameContinuationState();
    if (saved.kind === 'refused') refuseStorage();
    retainedCommand.current = saved.kind === 'valid' ? saved.value : null;
    if (saved.kind === 'valid' && saved.value.submitted) {
      attempt.current = saved.value;
      remember('unknown');
    } else setOutcome(history.current);
    const retireReview = () => {
      if (attempt.current?.submitted) history.current = attempt.current.acknowledged ? 'acknowledged' : 'unknown';
      active = false;
      reads.current?.abort();
      attempt.current = null;
      retainedCommand.current = null;
      currentTarget.current = null;
    };
    const pagehide = () => {
      const selected = attempt.current;
      const submitted = selected?.submitted;
      retireReview();
      // Clear the cached DOM before it can be restored, as well as retiring callbacks.
      flushSync(() => {
        setOutcome(history.current);
        setCurrent(null);
        setHandle('');
        setConfirmed(false);
        setRenamed('');
        setMessage('');
        setInputError('');
        setReturned(false);
        setManagementReturned(false);
        setPending(false);
        setLocked(false);
      });
      if (selected && !submitted && !departure?.current.allow) clearRenameContinuation(selected);
    };
    retire.current = retireReview;
    window.addEventListener('pagehide', pagehide);
    return () => {
      retireReview();
      retire.current = () => {};
      window.removeEventListener('pagehide', pagehide);
    };
  }, [departure, refuseStorage]);

  const receiveCurrent = useCallback(
    (result: RenameRead, expected: RenameContinuation | null) => {
      const previous = currentTarget.current;
      const state = readRenameContinuationState();
      if (
        storageRefused.current ||
        state.kind === 'refused' ||
        (state.kind === 'valid' && (!expected || !sameRenameContinuation(state.value, expected)))
      ) {
        refuseStorage();
        return;
      }
      const stored = state.kind === 'valid' ? state.value : null;
      const saved = stored && expected && sameRenameContinuation(stored, expected) ? stored : null;
      const candidate: RenameAttempt | null = attempt.current ?? retainedCommand.current;
      const live = !stored || (candidate && sameRenameContinuation(stored, candidate)) ? candidate : null;
      if (live?.submitted || stored?.submitted) remember(live?.acknowledged ? 'acknowledged' : 'unknown');
      const recovered =
        history.current === 'unknown' && saved && !saved.submitted && !live?.submitted
          ? null
          : recoverRenameAttempt(result, saved, live, previous);
      // Later refusal or a replacement viewer cannot settle an earlier unknown send.
      if (saved && !saved.submitted && !recovered && history.current !== 'unknown') {
        clearRenameContinuation(saved);
        retainedCommand.current = null;
      }
      attempt.current = recovered;
      currentTarget.current = result.kind === 'ready' ? result.target : null;
      setHandle(recovered?.operation.handle ?? '');
      setLocked(Boolean(recovered?.submitted));
      setConfirmed(false);
      setReturned(Boolean(recovered));
      setManagementReturned(result.kind === 'ready' && result.target.managementReviewReturned === true);
      setInputError('');
      setMessage('');
      // Only known unsent work may silently release a departure guard.
      if (!recovered && history.current !== 'unknown') revoke?.();
      setCurrent(result);
    },
    [revoke, history, refuseStorage],
  );

  // Initial loading and explicit recovery share the same ownership boundary.
  const reload = useCallback(async () => {
    const isCurrent = owner.current!;
    if (!isCurrent() || busy.current) return;
    busy.current = true;
    setPending(true);
    setCurrent(null);
    setConfirmed(false);
    const controller = new AbortController();
    reads.current = controller;
    const stored = readRenameContinuationState();
    if (
      stored.kind === 'refused' ||
      (stored.kind === 'valid' &&
        retainedCommand.current &&
        !sameRenameContinuation(stored.value, retainedCommand.current))
    )
      refuseStorage();
    const expected = stored.kind === 'valid' ? stored.value : null;
    try {
      const result = await source.readCurrent(controller.signal);
      if (isCurrent()) receiveCurrent(result, expected);
    } catch {
      if (isCurrent()) receiveCurrent({ kind: 'unavailable' }, expected);
    } finally {
      if (isCurrent()) {
        busy.current = false;
        setPending(false);
        if (focusAfterRead.current) {
          focusAfterRead.current = false;
          reviewFocus.current?.focus();
        }
      }
    }
  }, [source, receiveCurrent, refuseStorage]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useLayoutEffect(() => {
    if (focusHistory.current && !pending) {
      focusHistory.current = false;
      (reviewFocus.current?.querySelector<HTMLElement>('[data-rename-history]') ?? reviewFocus.current)?.focus();
    } else if (inputError) input.current?.focus();
    else if (message || current?.kind === 'unavailable' || current?.kind === 'refused')
      (alert.current ?? reviewFocus.current)?.focus();
    else if (current?.kind === 'signed-out' || current?.kind === 'management-auth-required')
      reviewFocus.current?.focus();
  }, [inputError, message, current?.kind, pending]);
  useLayoutEffect(() => {
    if (blocker?.status === 'blocked')
      departureDialog.current?.querySelector<HTMLButtonElement>('[data-stay]')?.focus();
  }, [blocker?.status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isCurrent = owner.current!;
    if (!isCurrent() || busy.current || current?.kind !== 'ready' || !confirmed) return;
    if (!permitsCommand()) return;
    const normalized = normalizeSignupHandle(handle);
    if (!normalized || (normalized === current.target.handle && !attempt.current?.submitted)) {
      setInputError(m.auth_rename_invalid());
      return;
    }
    if (outcome === 'unknown' && !attempt.current) return;
    const selected = attempt.current ?? createRenameAttempt(current.target, handle);
    if (!selected) return;
    attempt.current = selected;
    retainedCommand.current = selected;
    busy.current = true;
    setPending(true);
    setMessage('');
    setInputError('');
    try {
      const controller = new AbortController();
      reads.current = controller;
      const result = await source.run(
        selected,
        () => isCurrent() && renameContinuationPermits(selected),
        controller.signal,
      );
      if (!isCurrent() || !permitsCommand(selected)) return;
      setLocked(selected.submitted);
      if (selected.submitted) remember(selected.acknowledged ? 'acknowledged' : 'unknown');
      if (result.kind === 'renamed') {
        // Acknowledgement settles this command even if its submitted-marker write failed.
        const stored = readRenameContinuationState();
        if (stored.kind === 'valid' && sameRenameContinuation(stored.value, selected))
          clearRenameContinuation(stored.value);
        attempt.current = null;
        retainedCommand.current = null;
        remember('acknowledged');
        revoke?.();
        setRenamed(result.target.handle ?? '');
      } else if (result.kind === 'acknowledged') {
        // Acknowledgement settles this command even if its submitted-marker write failed.
        const stored = readRenameContinuationState();
        if (stored.kind === 'valid' && sameRenameContinuation(stored.value, selected))
          clearRenameContinuation(stored.value);
        attempt.current = null;
        retainedCommand.current = null;
        receiveCurrent(result.current, selected);
        remember('acknowledged');
        setLocked(false);
        revoke?.();
      } else if (result.kind === 'step-up') {
        setHandle('');
        setConfirmed(false);
        setReturned(false);
        currentTarget.current = null;
        setCurrent({ kind: 'management-auth-required', accountId: selected.accountId });
        // Keep the exact live command if persistence or handoff fails.
        if (!permitsCommand(selected)) return;
        if (!saveRenameContinuation(selected)) {
          setMessage(m.auth_rename_unavailable());
          return;
        }
        setConfirmed(false);
        if (departure) departure.current.allow = true;
        const handedOff = await source.stepUp(selected, () => isCurrent() && renameContinuationPermits(selected));
        if (isCurrent() && !permitsCommand(selected)) {
          if (departure) departure.current.allow = false;
          return;
        }
        if (isCurrent() && !handedOff) {
          if (departure) departure.current.allow = false;
          setMessage(m.auth_rename_unavailable());
        }
      } else if (result.kind === 'conflict' || result.kind === 'denied') {
        if (!selected.submitted) clearRenameContinuation(selected);
        receiveCurrent(result.kind === 'conflict' ? result.current : (result.current ?? { kind: 'refused' }), selected);
        if (selected.submitted) remember(selected.acknowledged ? 'acknowledged' : 'unknown');
        setMessage(result.kind === 'conflict' ? m.auth_rename_conflict() : m.auth_rename_denied());
      } else {
        if (result.current) {
          receiveCurrent(result.current, selected);
          setReturned(false);
        }
        if (selected.submitted) remember(selected.acknowledged ? 'acknowledged' : 'unknown');
        if (result.kind === 'unknown' && selected.submitted) focusHistory.current = true;
        else setMessage(result.kind === 'unknown' ? m.auth_rename_unknown() : m.auth_rename_unavailable());
      }
    } catch {
      if (isCurrent()) {
        if (departure) departure.current.allow = false;
        if (!permitsCommand(selected)) return;
        setLocked(selected.submitted);
        if (selected.submitted) remember(selected.acknowledged ? 'acknowledged' : 'unknown');
        if (selected.submitted) focusHistory.current = true;
        else setMessage(m.auth_rename_unavailable());
      }
    } finally {
      if (isCurrent()) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  async function continueWithManagementAuthentication() {
    if (current?.kind !== 'management-auth-required' || !source.stepUpForReview || busy.current) return;
    const isCurrent = owner.current!;
    const selected = attempt.current;
    if (!isCurrent() || !permitsCommand(selected)) return;
    busy.current = true;
    setPending(true);
    setMessage('');
    if (departure) departure.current.allow = true;
    try {
      const owns = () => isCurrent() && !storageRefused.current && renameContinuationPermits(selected);
      const handedOff = selected
        ? await source.stepUp(selected, owns)
        : await source.stepUpForReview(current.accountId, owns);
      if (isCurrent() && !permitsCommand(selected)) {
        if (departure) departure.current.allow = false;
        return;
      }
      if (isCurrent() && !handedOff) {
        if (departure) departure.current.allow = false;
        setMessage(m.auth_rename_unavailable());
      }
    } catch {
      if (isCurrent()) {
        if (departure) departure.current.allow = false;
        setMessage(m.auth_rename_unavailable());
      }
    } finally {
      if (isCurrent()) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  const candidate = normalizeSignupHandle(handle);
  const unchanged = !locked && current?.kind === 'ready' && candidate !== null && candidate === current.target.handle;
  const fieldError = unchanged ? m.auth_rename_unchanged() : inputError;
  const hasChangedInput =
    handle.trim().length > 0 &&
    (candidate === null || candidate !== (current?.kind === 'ready' ? current.target.handle : null));
  const retained = readRenameContinuationState();
  if (departure)
    departure.current.protected =
      !renamed &&
      (hasChangedInput ||
        outcome === 'unknown' ||
        Boolean(attempt.current?.submitted) ||
        (retained.kind === 'valid' && retained.value.submitted) ||
        (pending && attempt.current !== null));

  function stay() {
    focusAfterStay.current = true;
    blocker?.status === 'blocked' && blocker.reset();
  }

  function leave() {
    departure && (departure.current.allow = true);
    if (!storageRefused.current && attempt.current && !attempt.current.submitted) {
      clearRenameContinuation(attempt.current);
      attempt.current = null;
    }
    retire.current();
    blocker?.status === 'blocked' && blocker.proceed();
  }

  if (renamed)
    return (
      <AuthPage returnToSecurity showLeaveNotice={false} heading={m.auth_rename_heading()}>
        <Alert role="status">
          <AlertDescription>{m.auth_rename_success({ handle: renamed })}</AlertDescription>
        </Alert>
      </AuthPage>
    );
  return (
    <>
      <AuthPage returnToSecurity showLeaveNotice={false} heading={m.auth_rename_heading()}>
        <div className="mt-6 grid gap-4" ref={reviewFocus} tabIndex={-1} aria-label={m.auth_rename_heading()}>
          <RenameRecoveryNotice history={outcome} observed={current?.kind === 'ready'} />
          {pending ? <p role="status">{m.auth_inventory_loading()}</p> : null}
          {!current ? null : current.kind === 'signed-out' ? (
            <p>
              {m.auth_rename_signed_out()}{' '}
              <a href="/login" className="underline">
                {m.auth_security_sign_in()}
              </a>
            </p>
          ) : current.kind === 'management-auth-required' ? (
            <>
              <p>{m.auth_rename_management_auth_required()}</p>
              {message ? (
                <ErrorAlert ref={alert} tabIndex={-1}>
                  {message}
                </ErrorAlert>
              ) : null}
              <Button
                type="button"
                disabled={pending}
                aria-busy={pending}
                onClick={() => void continueWithManagementAuthentication()}
              >
                {m.auth_rename_management_authenticate()}
              </Button>
            </>
          ) : current.kind === 'refused' ? (
            <ErrorAlert ref={alert} tabIndex={-1}>
              {m.auth_rename_denied()}
            </ErrorAlert>
          ) : current.kind === 'unavailable' ? (
            <>
              {current.target && outcome !== 'unknown' ? (
                <>
                  <p>{m.auth_rename_actor({ accountId: current.target.accountId })}</p>
                  <p>{m.auth_rename_current({ handle: current.target.handle ?? m.auth_rename_no_handle() })}</p>
                </>
              ) : null}
              <ErrorAlert ref={alert} tabIndex={-1}>
                {m.auth_rename_unavailable()}
              </ErrorAlert>
            </>
          ) : outcome === 'unknown' && !attempt.current ? null : (
            <form
              className="grid gap-4"
              method="post"
              action="/account-operations/approve"
              noValidate
              onSubmit={submit}
            >
              {!locked ? <p>{m.auth_rename_description()}</p> : null}
              <div className="grid gap-1 wrap-anywhere">
                <p className="font-semibold">
                  {m.auth_rename_current({
                    handle: current.target.handle ? `@${current.target.handle}` : m.auth_rename_no_handle(),
                  })}
                </p>
                <p className="text-sm text-muted-foreground">
                  {m.auth_rename_actor({ accountId: current.target.accountId })}
                </p>
              </div>
              {managementReturned && !returned ? (
                <Alert role="status">
                  <AlertDescription>{m.auth_rename_management_returned()}</AlertDescription>
                </Alert>
              ) : null}
              {returned ? (
                <Alert role="status">
                  <AlertDescription>{m.auth_rename_reconfirm()}</AlertDescription>
                </Alert>
              ) : null}
              <Field data-invalid={Boolean(fieldError)}>
                <FieldLabel htmlFor="rename-handle">{m.auth_rename_handle()}</FieldLabel>
                {!locked ? (
                  <p id="rename-handle-help" className="text-sm text-muted-foreground">
                    {m.auth_organization_handle_invalid()}
                  </p>
                ) : null}
                <Input
                  ref={input}
                  id="rename-handle"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={handle}
                  disabled={pending || locked || outcome === 'unknown'}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={
                    locked ? undefined : fieldError ? 'rename-handle-help rename-handle-error' : 'rename-handle-help'
                  }
                  onChange={(event) => {
                    if (!permitsCommand() || attempt.current?.submitted || outcome === 'unknown') return;
                    setHandle(event.target.value);
                    setConfirmed(false);
                    setReturned(false);
                    setInputError('');
                    if (attempt.current) clearRenameContinuation(attempt.current);
                    attempt.current = null;
                    retainedCommand.current = null;
                  }}
                />
                {fieldError ? <FieldError id="rename-handle-error">{fieldError}</FieldError> : null}
              </Field>
              {current.target.handle ? <p>{m.auth_rename_forwarding()}</p> : null}
              {candidate && !unchanged ? (
                <Field>
                  <FieldLabel
                    className="items-start gap-3 rounded-xl bg-muted/50 p-4 wrap-anywhere"
                    htmlFor="rename-confirm"
                  >
                    <input
                      id="rename-confirm"
                      type="checkbox"
                      checked={confirmed}
                      disabled={pending}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    <span>{m.auth_rename_confirm({ handle: candidate })}</span>
                  </FieldLabel>
                </Field>
              ) : null}
              {message ? (
                <ErrorAlert tabIndex={-1} ref={alert}>
                  {message}
                </ErrorAlert>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {departure ? (
                  <Link to="/security" preload={false} className={authLinkClass()}>
                    {m.auth_account_operation_return()}
                  </Link>
                ) : (
                  <a href="/security" className={authLinkClass()}>
                    {m.auth_account_operation_return()}
                  </a>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={pending || !confirmed || !candidate}
                  aria-busy={pending}
                >
                  {locked ? m.auth_rename_retry() : m.auth_rename_submit()}
                </Button>
              </div>
            </form>
          )}
          <Button
            variant={current?.kind === 'unavailable' ? 'default' : 'ghost'}
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() => {
              focusAfterRead.current = true;
              void reload();
            }}
          >
            {m.auth_rename_reload()}
          </Button>
        </div>
      </AuthPage>
      <AuthDepartureDialog
        open={blocker?.status === 'blocked'}
        title={m.auth_rename_departure_heading()}
        description={
          outcome === 'unknown' || attempt.current?.submitted
            ? m.auth_rename_departure_pending()
            : m.auth_rename_departure_unsent()
        }
        ref={departureDialog}
        onKeyDownCapture={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            stay();
          }
        }}
        onStay={stay}
        onLeave={leave}
        stayLabel={m.auth_rename_stay()}
        leaveLabel={m.auth_rename_leave()}
        finalFocus={() => {
          if (focusAfterStay.current) {
            focusAfterStay.current = false;
            (input.current && !input.current.disabled ? input.current : reviewFocus.current)?.focus();
            return false;
          }
        }}
      />
    </>
  );
}
