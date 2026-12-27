import { AppMark } from '../connected-app-row';
import { ClientIdentifier, PermissionAccount } from '../permission-identity';
import { createFileRoute, Link, useBlocker, useRouter } from '@tanstack/react-router';
import { AuthButton as Button } from '../button';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { AuthPage } from '../frame';
import { createConsentDecision, type ConsentDecision } from '../consent';
import { ConsentDepartureView } from '../consent-recovery-view';
import { createConsentRequestReturn, type ConsentNotices } from '../consent-request-return';
import { ConsentRequestReturnView } from '../consent-request-return-view';
import { ErrorAlert } from '../alert';
import { ConsentPermissions, ConsentReviewGroups } from '../consent-permissions-view';

export const Route = createFileRoute('/consent')({
  head: () => ({ meta: [{ title: `${m.auth_consent_heading()} · REZICS` }] }),
  component: ConsentPage,
});

function ConsentPage() {
  const [notices, setNotices] = useState<ConsentNotices>({});
  const [outcomes] = useState(() => createConsentRequestReturn(setNotices));
  const { history, options } = useRouter();
  const readQuery = () => history.location.search;
  // The router's normalized location can coerce scope strings such as 1e3.
  const query = useSyncExternalStore(history.subscribe, readQuery, readQuery);
  const parameters = new URLSearchParams(query);
  const clients = parameters.getAll('client_id');
  const scopes = parameters.getAll('scope');
  // The router serializes duplicate query operands as arrays before rendering.
  const operands = options.parseSearch(query);
  const invalid =
    clients.length !== 1 || scopes.length > 1 || Array.isArray(operands.client_id) || Array.isArray(operands.scope);
  const clientId = invalid ? '' : (clients[0] ?? '');
  const scope = invalid ? '' : (scopes[0] ?? '');
  return (
    <AuthPage heading={m.auth_consent_heading()}>
      <ConsentRequest
        key={JSON.stringify([clientId, scope, invalid])}
        clientId={clientId}
        scope={scope}
        invalid={invalid}
        notices={notices}
        outcomes={outcomes}
      />
    </AuthPage>
  );
}

function ConsentRequest({
  clientId,
  scope,
  invalid,
  notices,
  outcomes,
}: {
  clientId: string;
  scope: string;
  invalid: boolean;
  notices: ConsentNotices;
  outcomes: ReturnType<typeof createConsentRequestReturn>;
}) {
  const hasRequest = !invalid && !!clientId;
  const [{ state, consent, approved, pending, message, uncertain, unattributedUncertain, history }, setDecision] =
    useState<ConsentDecision>({
      state: hasRequest ? 'loading' : 'not-found',
      pending: false,
      uncertain: false,
      unattributedUncertain: false,
      history: 'none',
    });
  const decision = useRef<ReturnType<typeof createConsentDecision> | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const readRetry = useRef<HTMLButtonElement>(null);
  const focusAfterRead = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const shouldWarn = useCallback(() => decision.current?.shouldWarn() ?? false, []);
  const blocker = useBlocker({
    shouldBlockFn: () => {
      if (!shouldWarn()) return false;
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return true;
    },
    enableBeforeUnload: shouldWarn,
    withResolver: true,
  });
  const resolver = useRef(blocker);
  resolver.current = blocker;
  useLayoutEffect(
    () => () => {
      if (resolver.current.status === 'blocked') resolver.current.reset();
    },
    [],
  );
  const focusSummary = useCallback(() => {
    const target = summary.current;
    if (!target) return;
    target.focus();
    // A tall review can receive focus with only its last actions in view.
    if (target.getBoundingClientRect().top < 0) target.scrollIntoView?.({ block: 'start' });
  }, []);
  const stay = () => {
    if (decision.current && blocker.status === 'blocked') blocker.reset();
  };
  const navigate = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void router.navigate({ to: event.currentTarget.getAttribute('href')! });
  };
  const retry = () => {
    focusAfterRead.current = true;
    decision.current?.load();
  };

  useLayoutEffect(() => {
    if (invalid || !clientId) return;
    let active = true;
    const visit = createConsentDecision(
      clientId,
      scope,
      (value) => {
        if (active) setDecision(value);
      },
      outcomes.remember,
    );
    decision.current = visit;
    if (!invalid) visit.restore();
    let inactive = false;
    // Clear cached private DOM before the browser can freeze this document.
    const suspend = () => flushSync(() => visit.suspend());
    const refresh = () => {
      suspend();
      if (!invalid) visit.restore();
    };
    const restore = () => {
      if (!invalid) visit.restore();
    };
    const onBlur = () => {
      inactive = true;
    };
    const onFocus = () => {
      if (inactive && document.visibilityState === 'visible') {
        inactive = false;
        refresh();
      }
    };
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', restore);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      active = false;
      visit.dispose();
      decision.current = null;
    };
  }, [clientId, scope, invalid, outcomes]);

  const lookupUnavailable = hasRequest && (state === 'not-found' || state === 'failed');
  useLayoutEffect(() => {
    if (state === 'loading' || focusAfterRead.current) {
      if (state === 'failed' && focusAfterRead.current) readRetry.current?.focus();
      else focusSummary();
      // Focusing the retry alone can leave the separate Connected apps link below the viewport.
      if (lookupUnavailable) summary.current?.scrollIntoView?.({ block: 'nearest' });
      if (state !== 'loading') focusAfterRead.current = false;
    } else if (document.activeElement === document.body) focusSummary();
  }, [state, consent, focusSummary, lookupUnavailable]);

  useEffect(() => {
    if (message && document.activeElement !== readRetry.current) alert.current?.focus();
  }, [message]);

  const returnTo = `/consent?${new URLSearchParams({ client_id: clientId, scope }).toString()}`;
  const signIn = `/login?${new URLSearchParams({ return_to: returnTo })}`;
  // Only this live decision can pair an approval with the displayed app and account.
  const historyFirst = state !== 'approved' && (!!notices.first || notices.latest?.outcome === 'refused');
  const notice = (
    <ConsentRequestReturnView
      key="history"
      notices={notices}
      dismiss={outcomes.dismiss}
      focusCurrent={focusSummary}
      historyFirst={historyFirst}
    />
  );
  const reviewCurrent =
    hasRequest &&
    !pending &&
    state !== 'loading' &&
    (history !== 'none' || uncertain || unattributedUncertain || lookupUnavailable || state === 'signed-out') ? (
      <Button ref={readRetry} type="button" variant={state === 'approved' ? 'default' : 'outline'} onClick={retry}>
        {lookupUnavailable ? m.auth_consent_check_request() : m.auth_consent_review_current()}
      </Button>
    ) : null;

  return (
    <>
      {historyFirst ? notice : null}
      <div
        className="auth-login-form scroll-my-4 outline-offset-4"
        ref={summary}
        tabIndex={-1}
        aria-label={m.auth_consent_heading()}
      >
        {history !== 'none' && state !== 'approved' && state !== 'declined' ? (
          <h2 className="font-semibold">{m.auth_consent_current_request()}</h2>
        ) : null}
        {state === 'loading' ? <p role="status">{m.auth_consent_loading()}</p> : null}
        {state === 'signed-out' ? (
          <>
            <p>{m.auth_consent_sign_in_required()}</p>
            <a href={signIn} onClick={navigate}>
              {m.auth_login_heading()}
            </a>
          </>
        ) : null}
        {state === 'not-found' ? <p>{m.auth_consent_not_found()}</p> : null}
        {consent && (state === 'ready' || state === 'approved' || state === 'declined') ? (
          <>
            <div className="grid gap-4 wrap-anywhere">
              <div className="flex items-center gap-3">
                <AppMark id={consent.client_id} />
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-xl font-semibold">
                    <bdi>{consent.display_name?.trim() || m.auth_inventory_unnamed()}</bdi>
                  </h2>
                  <ClientIdentifier id={consent.client_id} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <PermissionAccount
                  account={{ email: consent.acting_account.email, accountId: consent.acting_account.account_id }}
                />
                {state === 'ready' && consent.decisions.switch_account ? (
                  <a className="w-fit py-2 text-sm underline underline-offset-4" href={signIn} onClick={navigate}>
                    {m.auth_login_switch_account()}
                  </a>
                ) : null}
              </div>
            </div>
            {state === 'approved' ? (
              <>
                <p role="status" className="font-medium">
                  {m.auth_consent_approved()}
                </p>
                {reviewCurrent}
                {approved?.length ? (
                  <ConsentPermissions granted heading={m.auth_consent_approved_permissions()} scopes={approved} />
                ) : (
                  <p>{m.auth_consent_approved_none()}</p>
                )}
              </>
            ) : state === 'declined' ? (
              <p role="status">
                {uncertain || history === 'unknown' || unattributedUncertain
                  ? m.auth_consent_declined_after_submission()
                  : m.auth_consent_declined()}
              </p>
            ) : (
              <ConsentReviewGroups consent={consent} />
            )}
            {state === 'ready' ? (
              <>
                {pending ? <p role="status">{m.auth_consent_sending()}</p> : null}
                {consent.decisions.allow ? (
                  <Button
                    type="button"
                    onClick={() => void decision.current?.approve()}
                    disabled={pending}
                    aria-busy={pending}
                  >
                    {m.auth_consent_approve()}
                  </Button>
                ) : null}
                {consent.decisions.decline ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => decision.current?.decline()}
                  >
                    {m.auth_consent_decline()}
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
        {message ? (
          <ErrorAlert tabIndex={-1} ref={alert}>
            {message}
          </ErrorAlert>
        ) : null}
        {lookupUnavailable ? <p className="text-sm text-muted-foreground">{m.auth_consent_lookup_limit()}</p> : null}
        {state !== 'approved' ? reviewCurrent : null}
        {lookupUnavailable ? (
          <div className="grid gap-1 border-t pt-4">
            <p className="text-sm">{m.auth_consent_check_grants()}</p>
            <Link to="/security" hash="connections" preload={false} className="w-fit py-2 underline underline-offset-4">
              {m.auth_security_connections()}
            </Link>
          </div>
        ) : (
          <a className="w-fit py-2 underline underline-offset-4" href="/security" onClick={navigate}>
            {m.auth_security_heading()}
          </a>
        )}
      </div>
      {!historyFirst ? notice : null}
      <ConsentDepartureView
        open={blocker.status === 'blocked'}
        stay={stay}
        focus={() => {
          if (!decision.current) return;
          const target = returnFocus.current;
          if (target?.isConnected && !target.matches(':disabled')) target.focus();
          else focusSummary();
        }}
        leave={() => {
          if (!decision.current || blocker.status !== 'blocked') return;
          decision.current?.suspend();
          blocker.proceed();
        }}
      />
    </>
  );
}
