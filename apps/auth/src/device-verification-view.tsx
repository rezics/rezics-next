import { PERSONAL_AGENT_CLIENT_ID, type PersonalAgentLifetime } from '@rezics/auth-contract';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { type FormEvent, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AgentLifetime } from './agent-lifetime';
import { ErrorAlert } from './alert';
import { AuthActions, AuthHelp, AuthTask, AuthTaskSection } from './auth-task-view';
import { AuthButton as Button, authLinkClass } from './button';
import {
  decideDevice,
  deviceLoginHref,
  deviceSwitchAccountHref,
  deviceViewer,
  inspectDeviceCode,
  type DeviceDecision,
  type DeviceReview,
} from './device-verification';
import { AuthPage } from './frame';
import { m } from './paraglide/messages.js';
import { Permission } from './permission-view';

type CodeIssue = 'unusable' | 'stale' | 'limited' | 'unavailable';
type Outcome = 'approved' | 'denied' | 'unknown';
type Page =
  | { kind: 'checking' | 'viewer-unavailable' | 'signed-out' | 'forbidden' }
  | { kind: 'code'; issue?: CodeIssue; pending?: boolean }
  | { kind: 'review'; value: DeviceReview; pending?: DeviceDecision }
  | { kind: 'outcome'; status: Outcome; agent: boolean };

function issueMessage(issue: CodeIssue) {
  switch (issue) {
    case 'unusable':
      return m.auth_device_code_unusable();
    case 'stale':
      return m.auth_device_review_stale();
    case 'limited':
      return m.auth_failure_rate_limited();
    case 'unavailable':
      return m.auth_device_unavailable();
  }
}

function outcomeMessage(status: Outcome, agent: boolean) {
  switch (status) {
    case 'approved':
      return agent ? m.auth_agent_approved() : m.auth_device_approved();
    case 'denied':
      return m.auth_device_denied();
    case 'unknown':
      return m.auth_device_unknown();
  }
}

export function DeviceVerificationPage() {
  const [page, setPage] = useState<Page>({ kind: 'checking' });
  const [code, setCode] = useState('');
  const [lifetime, setLifetime] = useState<PersonalAgentLifetime>('once');
  const current = useRef(page);
  const active = useRef<AbortController | null>(null);
  const hidden = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const resultMessage = useRef<HTMLParagraphElement>(null);

  const show = useCallback((next: Page) => {
    current.current = next;
    setPage(next);
  }, []);

  const start = useCallback(() => {
    if (hidden.current || active.current) return null;
    const controller = new AbortController();
    active.current = controller;
    return controller;
  }, []);

  const finish = useCallback((controller: AbortController) => {
    if (active.current !== controller) return false;
    active.current = null;
    return true;
  }, []);

  const readViewer = useCallback(async () => {
    const controller = start();
    if (!controller) return;
    show({ kind: 'checking' });
    const viewer = await deviceViewer(window.location.origin, controller.signal);
    if (!finish(controller)) return;
    if (viewer === 'signed-in') show({ kind: 'code' });
    else if (viewer === 'signed-out') show({ kind: 'signed-out' });
    else show({ kind: 'viewer-unavailable' });
  }, [finish, show, start]);

  useLayoutEffect(() => {
    const abort = () => {
      const controller = active.current;
      active.current = null;
      controller?.abort();
    };
    const hide = () => {
      hidden.current = true;
      const state = current.current;
      abort();
      // Clear the input before React can detach it on a cached navigation.
      if (input.current) input.current.value = '';
      flushSync(() => {
        setCode('');
        if (state.kind === 'review' && state.pending)
          show({ kind: 'outcome', status: 'unknown', agent: state.value.clientId === PERSONAL_AGENT_CLIENT_ID });
        else if (state.kind !== 'outcome') show({ kind: 'checking' });
      });
    };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      hidden.current = false;
      if (current.current.kind === 'checking') void readViewer();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    void readViewer();
    return () => {
      abort();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [readViewer, show]);

  useLayoutEffect(() => {
    if (page.kind === 'code' && !page.pending) input.current?.focus();
    if (page.kind === 'review' && !page.pending) reviewHeading.current?.focus();
    if (page.kind === 'outcome') resultMessage.current?.focus();
  }, [page]);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (current.current.kind !== 'code' || !code.trim()) return;
    const controller = start();
    if (!controller) return;
    show({ kind: 'code', pending: true });
    const result = await inspectDeviceCode(code, controller.signal);
    if (!finish(controller)) return;
    if (result.kind === 'review' || result.kind === 'signed-out' || result.kind === 'forbidden') {
      if (input.current) input.current.value = '';
      setCode('');
      setLifetime('once');
      show(result.kind === 'review' ? result : { kind: result.kind });
    } else {
      show({ kind: 'code', issue: result.kind });
    }
  }

  async function decide(decision: DeviceDecision) {
    const review = current.current;
    if (review.kind !== 'review') return;
    const controller = start();
    if (!controller) return;
    show({ ...review, pending: decision });
    const agent = review.value.clientId === PERSONAL_AGENT_CLIENT_ID;
    const result = await decideDevice(review.value.review, decision, controller.signal, agent ? lifetime : undefined);
    if (!finish(controller)) return;
    if (result.kind === 'approved' || result.kind === 'denied') show({ kind: 'outcome', status: result.kind, agent });
    else if (result.kind === 'unavailable') show({ kind: 'outcome', status: 'unknown', agent });
    else if (result.kind === 'signed-out' || result.kind === 'forbidden') show({ kind: result.kind });
    else show({ kind: 'code', issue: result.kind });
  }

  const agentReview = page.kind === 'review' && page.value.clientId === PERSONAL_AGENT_CLIENT_ID;
  return (
    <AuthPage heading={m.auth_device_heading()}>
      <AuthTask>
        {page.kind === 'checking' ? <p role="status">{m.auth_home_identity_loading()}</p> : null}
        {page.kind === 'viewer-unavailable' ? (
          <>
            <ErrorAlert>{m.auth_device_unavailable()}</ErrorAlert>
            <AuthActions>
              <Button onClick={() => void readViewer()}>{m.auth_route_failure_retry()}</Button>
            </AuthActions>
          </>
        ) : null}
        {page.kind === 'signed-out' ? (
          <AuthTaskSection>
            <p role="status">{m.auth_consent_sign_in_required()}</p>
            <AuthActions>
              <a className={authLinkClass('default')} href={deviceLoginHref}>
                {m.auth_login_heading()}
              </a>
            </AuthActions>
          </AuthTaskSection>
        ) : null}
        {page.kind === 'forbidden' ? <ErrorAlert>{m.auth_device_forbidden()}</ErrorAlert> : null}
        {page.kind === 'code' ? (
          <form className="grid min-w-0 gap-4" method="post" action="/device/verify/inspect" onSubmit={inspect}>
            {page.issue ? <ErrorAlert>{issueMessage(page.issue)}</ErrorAlert> : null}
            <Field className="min-w-0 gap-2">
              <FieldLabel htmlFor="device-user-code">{m.auth_device_code()}</FieldLabel>
              <Input
                ref={input}
                id="device-user-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                readOnly={page.pending}
                maxLength={32}
                aria-describedby="device-user-code-hint"
                required
              />
              <p id="device-user-code-hint" className="text-sm text-muted-foreground">
                {m.auth_device_code_hint()}
              </p>
            </Field>
            <AuthActions>
              <Button type="submit" disabled={page.pending} aria-busy={page.pending}>
                {m.auth_consent_heading()}
              </Button>
            </AuthActions>
          </form>
        ) : null}
        {page.kind === 'review' ? (
          <AuthTaskSection aria-labelledby="device-review-heading">
            <h2 id="device-review-heading" ref={reviewHeading} tabIndex={-1}>
              {m.auth_device_review({ client: page.value.clientName })}
            </h2>
            <p>{m.auth_login_current_account({ account: page.value.accountLabel })}</p>
            {page.value.deviceName ? (
              <div className="grid gap-1 rounded-lg bg-muted p-3">
                <strong className="wrap-anywhere">
                  <bdi>{page.value.deviceName}</bdi>
                </strong>
                <p className="text-sm">{agentReview ? m.auth_agent_trust() : m.auth_device_renewable()}</p>
              </div>
            ) : (
              <p>{m.auth_device_once()}</p>
            )}
            <ul aria-label={m.auth_consent_heading()} className="grid min-w-0 divide-y">
              {page.value.scopes.map((scope) => (
                <li key={scope} className="grid min-w-0 gap-1 py-2 first:pt-0 last:pb-0">
                  <Permission scope={scope} compact />
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">{m.auth_device_scope_limit()}</p>
            {agentReview ? (
              <AgentLifetime value={lifetime} change={setLifetime} disabled={Boolean(page.pending)} />
            ) : (
              <p className="text-sm font-medium">{m.auth_device_review_hint()}</p>
            )}
            <AuthActions>
              <Button
                onClick={() => void decide('approve')}
                disabled={Boolean(page.pending)}
                aria-busy={page.pending === 'approve'}
              >
                {m.auth_consent_approve()}
              </Button>
              <Button
                variant="outline"
                onClick={() => void decide('deny')}
                disabled={Boolean(page.pending)}
                aria-busy={page.pending === 'deny'}
              >
                {m.auth_consent_decline()}
              </Button>
            </AuthActions>
          </AuthTaskSection>
        ) : null}
        {page.kind === 'forbidden' || ((page.kind === 'code' || page.kind === 'review') && !page.pending) ? (
          <AuthHelp aria-label={m.auth_login_help()}>
            <a href={deviceSwitchAccountHref}>{m.auth_login_switch_account()}</a>
          </AuthHelp>
        ) : null}
        {page.kind === 'outcome' ? (
          <AuthTaskSection>
            <p role="status" ref={resultMessage} tabIndex={-1}>
              {outcomeMessage(page.status, page.agent)}
            </p>
            {page.agent && page.status !== 'denied' ? (
              <a href="/security#devices" className={authLinkClass('default')}>
                {m.auth_agent_review_access()}
              </a>
            ) : null}
            {page.status === 'unknown' ? null : (
              <AuthActions>
                <Button variant="outline" onClick={() => void readViewer()}>
                  {m.auth_device_another_code()}
                </Button>
              </AuthActions>
            )}
          </AuthTaskSection>
        ) : null}
      </AuthTask>
    </AuthPage>
  );
}
