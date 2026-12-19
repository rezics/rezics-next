import { readingStepUpTarget, type DeveloperClaim } from '@rezics/auth-contract';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AuthTask } from './auth-task-view';
import { AuthButton, authLinkClass } from './button';
import { ConnectApproval } from './connect-approval';
import { connectClaimMessages } from './connect-claim-messages';
import { parseConnectReview, type ConnectReview } from './connect-review';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { privateAuthRead } from './private-auth-read';
import { readJsonBounded } from './private-auth-json';

async function send(path: '/connect/review' | '/connect/decision', body: object, signal: AbortSignal) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  // Review can include a profile, two copies of the account email and a book title and status.
  const limit = path === '/connect/review' ? 24 * 1024 : 8 * 1024;
  return { status: response.status, value: response.ok ? await readJsonBounded(response, limit, signal) : null };
}

export function ConnectRequest({ query }: { query: string }) {
  const locale = useInterfaceLocale();
  const [state, setState] = useState<
    ConnectReview | 'loading' | 'login' | 'invalid' | 'unavailable' | 'stale' | 'unknown'
  >('loading');
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const operation = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const approvalSent = useRef(false);
  const login = `/login?${new URLSearchParams({ return_to: '/connect/authorize' + query })}`;
  useLayoutEffect(() => {
    const enter = () => {
      submitting.current = false;
      setBusy(false);
      // Leaving after sending approval cannot undo it. Never present a second
      // decision on a cached return while the earlier outcome is unknown.
      if (approvalSent.current) {
        setState('unknown');
        return;
      }
      const controller = new AbortController();
      operation.current = controller;
      setState('loading');
      void privateAuthRead(async (signal) => {
        const { status, value } = await send('/connect/review', { query }, signal);
        if (signal.aborted || controller !== operation.current) return;
        setState(
          status === 200
            ? parseConnectReview(value, query)
            : status === 401
              ? 'login'
              : status === 409
                ? 'stale'
                : status === 429 || status >= 500
                  ? 'unavailable'
                  : 'invalid',
        );
      }, controller.signal).catch(() => {
        if (controller === operation.current) setState('unavailable');
      });
    };
    const leave = () => {
      operation.current?.abort();
      operation.current = null;
    };
    const hide = () => {
      leave();
      flushSync(() => setState('loading'));
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) enter();
    };
    enter();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', back);
    return () => {
      leave();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', back);
    };
  }, [query, attempt]);

  const decide = async (app: ConnectReview, allow: boolean, choices: DeveloperClaim[]) => {
    if (!operation.current || submitting.current) return;
    submitting.current = true;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    try {
      const { status, value } = await privateAuthRead((signal) => {
        approvalSent.current = allow;
        const claims = allow ? choices : [];
        return send('/connect/decision', { query, allow, claims, until: app.until, review: app.review }, signal);
      }, controller.signal);
      if (controller !== operation.current) return;
      if (status === 409) {
        approvalSent.current = false;
        setState('stale');
        return;
      }
      if (
        status !== 200 ||
        !value ||
        typeof value !== 'object' ||
        !('redirect' in value) ||
        typeof value.redirect !== 'string'
      )
        throw new Error();
      const target = new URL(value.redirect);
      if (
        target.hash ||
        target.searchParams.size !== 3 ||
        target.searchParams.get('state') !== new URLSearchParams(query).get('state') ||
        target.searchParams.get('iss') !== `${window.location.origin}/connect` ||
        (allow ? !target.searchParams.get('code') : target.searchParams.get('error') !== 'access_denied')
      )
        throw new Error();
      target.search = '';
      if (target.href !== app.redirect_uri) throw new Error();
      window.location.replace(value.redirect);
      approvalSent.current = false;
    } catch {
      if (controller === operation.current) setState(allow ? 'unknown' : 'unavailable');
    }
  };

  if (typeof state === 'string')
    return (
      <AuthTask>
        <p role="status">
          {state === 'loading'
            ? m.auth_consent_loading()
            : state === 'login'
              ? m.auth_consent_sign_in_required()
              : state === 'invalid'
                ? m.auth_consent_not_found()
                : state === 'stale'
                  ? m.auth_consent_stale_review()
                  : state === 'unknown'
                    ? m.auth_consent_history_unknown()
                    : m.auth_failure_unavailable()}
        </p>
        {state === 'login' ? (
          <a href={login} className={authLinkClass('default')}>
            {m.auth_login_heading()}
          </a>
        ) : state === 'unknown' ? (
          <>
            <a href="/security#connections" referrerPolicy="no-referrer" className={authLinkClass()}>
              {m.auth_consent_review_current()}
            </a>
            <a href="/sharing" referrerPolicy="no-referrer" className={authLinkClass('link')}>
              {connectClaimMessages(locale).sharing}
            </a>
          </>
        ) : state === 'invalid' ? (
          <a href={login + '&prompt=select_account'} className={authLinkClass('link')}>
            {m.auth_login_switch_account()}
          </a>
        ) : state !== 'loading' ? (
          <AuthButton onClick={() => retry(attempt + 1)}>{m.auth_login_retry()}</AuthButton>
        ) : null}
      </AuthTask>
    );
  const stepUpHref = state.reading?.step_up
    ? readingStepUpTarget(query.startsWith('?') ? query.slice(1) : query)
    : undefined;
  return (
    <ConnectApproval
      key={state.review}
      review={state}
      busy={busy}
      login={login}
      stepUpHref={stepUpHref === '/security' ? undefined : stepUpHref}
      decide={(allow, choices) => void decide(state, allow, choices)}
    />
  );
}
