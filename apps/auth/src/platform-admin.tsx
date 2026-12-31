import { AuthIdentifier } from './auth-identifier';
import { AccountIdentifier } from './private-account';
import { AdminActivityList } from './platform-admin-activity';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, Fingerprint, History, Search, ShieldCheck } from 'lucide-react';
import {
  ADMIN_REPLY_BYTES,
  PLATFORM_ADMIN_PROFILE,
  adminReplyMatches,
  isAdminRequest,
  type AdminAccount,
  type AdminChange,
  type AdminProduct,
  type AdminRequest,
  type AdminResult,
} from '@rezics/auth-contract';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ErrorAlert } from './alert';
import { authPostBounded } from './api';
import { authFocusClass, AuthActions, AuthHelp, AuthNotice, AuthTask, AuthTaskSection } from './auth-task-view';
import { AuthenticatorChallengeView } from './authenticator-challenge-view';
import { AuthButton as Button, authLinkClass } from './button';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { signInWithPasskey } from './passkeys';
import { signInResult } from './sign-in';
import { submitSignInFactor, type SignInChallenge } from './sign-in-transport';
import { stepUpFailure } from './step-up';
import './platform-admin.css';

type Session = Extract<AdminResult, { operation: 'session' }>;
type Activity = Extract<AdminResult, { operation: 'audit' }>;
type ProductChange = Extract<AdminChange, { product: AdminProduct }>;
type Receipt = { transactionId: string; productChange?: ProductChange };
type Failure = 'verify' | 'denied' | 'unavailable' | 'stale' | 'unknown';
type View = Session | Failure | 'loading';

async function send(input: AdminRequest, signal: AbortSignal): Promise<AdminResult | Failure> {
  if (!isAdminRequest(input)) return 'stale';
  const result = await authPostBounded('/platform-admin', input, ADMIN_REPLY_BYTES, signal);
  if (result.ok && adminReplyMatches(result.body, input)) return result.body;
  if ('key' in input && (result.ok || result.status >= 500 || result.status === 401)) return 'unknown';
  if (!result.ok && result.status === 401) return 'verify';
  if (!result.ok && result.status === 403) return 'denied';
  if (!result.ok && (result.status === 409 || result.status === 400)) return 'stale';
  return 'unavailable';
}

export function PlatformAdminPage() {
  const locale = useInterfaceLocale();
  const [view, setView] = useState<View>('loading');
  const [challenge, setChallenge] = useState<SignInChallenge | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const start = () => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setPending(true);
    setMessage('');
    return request;
  };
  const complete = (request: AbortController) => {
    if (request !== active.current) return false;
    active.current = null;
    setPending(false);
    return true;
  };
  async function session(request: AbortController) {
    const response = await send({ operation: 'session' }, request.signal);
    if (!complete(request)) return;
    setChallenge(null);
    setView(
      typeof response === 'string'
        ? response
        : response.operation === 'session' && response.expiresAt > Date.now()
          ? response
          : 'verify',
    );
  }
  function check() {
    const request = start();
    if (request) void session(request);
  }
  useEffect(() => {
    check();
    const retire = () => {
      active.current?.abort();
      active.current = null;
    };
    const hide = () => {
      retire();
      flushSync(() => {
        setChallenge(null);
        setMessage('');
        setPending(false);
        setView('verify');
      });
    };
    window.addEventListener('pagehide', hide);
    return () => {
      retire();
      window.removeEventListener('pagehide', hide);
    };
  }, []);
  useEffect(() => {
    if (typeof view === 'string') return;
    const expire = () => {
      if (Date.now() >= view.expiresAt) setView('verify');
    };
    const timer = setTimeout(expire, Math.max(0, view.expiresAt - Date.now()));
    window.addEventListener('focus', expire);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', expire);
    };
  }, [view]);

  async function signIn(factor?: { method: 'totp' | 'backup_code'; code: string }) {
    const request = start();
    if (!request) return;
    try {
      const result =
        challenge && factor
          ? signInResult(await submitSignInFactor(challenge, factor.method, factor.code, PLATFORM_ADMIN_PROFILE), true)
          : await signInWithPasskey({ platformAdmin: true, isCurrent: () => active.current === request });
      if (active.current !== request) return;
      if (result.ok) return await session(request);
      if (result.reason === 'second-factor') setChallenge(result.challenge);
      else if (result.reason !== 'cancelled') {
        if (result.reason !== 'factor-invalid' && result.reason !== 'rate-limited') setChallenge(null);
        setMessage(stepUpFailure(result));
      }
    } catch {
      if (request === active.current) setMessage(m.auth_failure_unavailable());
    } finally {
      complete(request);
    }
  }

  return (
    <AuthPage heading={m.auth_admin_heading()}>
      <AuthTask>
        <AuthHelp>
          <a href="/">{m.auth_security_rezics_account()}</a>
          <a href="/security#passkeys">{m.auth_security_passkey_add()}</a>
          {typeof view !== 'string' && <a href="/security#authenticator">{m.auth_factor_heading()}</a>}
        </AuthHelp>
        {typeof view !== 'string' ? (
          <>
            <AuthNotice>
              <p className="flex items-center gap-2 font-medium">
                <ShieldCheck size={16} aria-hidden="true" />
                {m.auth_admin_until({ time: new Date(view.expiresAt).toLocaleTimeString(locale) })}
              </p>
              <AccountIdentifier accountId={view.viewerId} />
            </AuthNotice>
            <AdminWorkspace key={view.viewerId} session={view} leave={setView} />
          </>
        ) : view === 'loading' ? (
          <p role="status">{m.auth_inventory_loading()}</p>
        ) : challenge ? (
          <AuthenticatorChallengeView
            pending={pending}
            message={message}
            onSubmit={(method, code) => void signIn({ method, code })}
            onCancel={() => {
              setMessage('');
              setChallenge(null);
            }}
          />
        ) : (
          <AuthTaskSection>
            {view === 'denied' && <ErrorAlert>{m.auth_admin_denied()}</ErrorAlert>}
            {view === 'unavailable' && <ErrorAlert>{m.auth_account_operation_unavailable()}</ErrorAlert>}
            {view === 'unknown' && <ErrorAlert>{m.auth_admin_unknown()}</ErrorAlert>}
            <p>{m.auth_admin_verify()}</p>
            {message && <ErrorAlert>{message}</ErrorAlert>}
            <AuthActions>
              <Button disabled={pending} aria-busy={pending} onClick={() => void signIn()}>
                <Fingerprint aria-hidden="true" size={16} />
                {m.auth_login_passkey()}
              </Button>
              {view === 'unavailable' && (
                <Button variant="outline" disabled={pending} onClick={check}>
                  {m.auth_route_failure_retry()}
                </Button>
              )}
              <a className={authLinkClass('outline')} href="/login">
                {m.auth_login_switch_account()}
              </a>
            </AuthActions>
          </AuthTaskSection>
        )}
      </AuthTask>
    </AuthPage>
  );
}

function AdminWorkspace({ session, leave }: { session: Session; leave: (reason: Failure) => void }) {
  const locale = useInterfaceLocale();
  const { viewerId } = session;
  const [identity, setIdentity] = useState('');
  const [account, setAccount] = useState<AdminAccount | null>(null);
  const [review, setReview] = useState<AdminChange | null>(null);
  const [status, setStatus] = useState<'missing' | 'stale' | 'invalid' | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const activityHeading = useRef<HTMLHeadingElement>(null);
  const lookupInput = useRef<HTMLInputElement>(null);

  function back() {
    const id = review ? ('product' in review ? review.product : review.operation) : target ? 'account-log' : 'all';
    flushSync(() => {
      setReview(null);
      setActivity(null);
    });
    workspace.current?.querySelector<HTMLButtonElement>('#admin-' + id)?.focus();
  }
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  useEffect(() => {
    if (activity) activityHeading.current?.focus();
    else if (account) heading.current?.focus();
    else if (status) lookupInput.current?.focus();
  }, [activity, account, review?.operation, status]);

  async function request(input: AdminRequest) {
    if (active.current) return;
    if (Date.now() >= session.expiresAt) return leave('verify');
    if (!isAdminRequest(input)) return setStatus('invalid');
    const pendingRequest = new AbortController();
    active.current = pendingRequest;
    setPending(true);
    setStatus(null);
    if ('key' in input) setReceipt(null);
    const result = await send(input, pendingRequest.signal);
    if (pendingRequest !== active.current) return;
    active.current = null;
    setPending(false);
    if (typeof result === 'string') {
      if (result !== 'stale') return leave(result);
      if (account) setIdentity(account.accountId);
      setAccount(null);
      setActivity(null);
      setReview(null);
      setStatus(result);
    } else if (result.operation === 'lookup') {
      setAccount(result.account);
      setReview(null);
      if (!result.account) setStatus('missing');
    } else if (result.operation === 'audit' && input.operation === 'audit') {
      setActivity(result);
      setTarget(input.targetId);
    } else if (result.operation === 'changed') {
      setReceipt({
        transactionId: result.transactionId,
        ...('product' in input && { productChange: { product: input.product, operation: input.operation } }),
      });
      setAccount(null);
      setReview(null);
      setActivity(null);
      setIdentity(result.accountId);
      await request({ operation: 'lookup', viewerId, identity: result.accountId });
    }
  }

  function lookup(value: string) {
    if (pending) return;
    setIdentity(value);
    setReceipt(null);
    setAccount(null);
    setReview(null);
    void request({ operation: 'lookup', viewerId, identity: value.trim() });
  }
  const audit = (targetId: string | null, cursor: string | null = null) =>
    void request({ operation: 'audit', viewerId, targetId, cursor });
  const productNames: Record<AdminProduct, string> = {
    vault: 'Vault',
    account_authenticator: m.auth_factor_heading(),
    device_authorization: m.auth_admin_device(),
    realm_discussion_classification: m.auth_admin_realm_discussion_classification(),
    realm_book_labels: m.auth_admin_realm_book_labels(),
    economy: m.auth_admin_economy(),
    platform_agent: m.auth_admin_platform_agent(),
    interactive_post_read: m.auth_admin_interactive_post_read(),
    interactive_post_run: m.auth_admin_interactive_post_run(),
    interactive_post_author: m.auth_admin_interactive_post_author(),
    interactive_post_review: m.auth_admin_interactive_post_review(),
  };
  const productScope: Partial<Record<AdminProduct, string>> = {
    realm_discussion_classification: m.auth_admin_realm_discussion_scope(),
    realm_book_labels: m.auth_admin_realm_book_labels_scope(),
    economy: review?.operation === 'revoke' ? m.auth_admin_economy_remove() : m.auth_admin_economy_grant(),
    platform_agent:
      review?.operation === 'revoke'
        ? m.auth_admin_platform_agent_remove()
        : account?.grants.economy
          ? m.auth_admin_platform_agent_grant()
          : m.auth_admin_platform_agent_pending(),
    interactive_post_read: m.auth_admin_interactive_post_read_scope(),
    interactive_post_run: m.auth_admin_interactive_post_run_scope(),
    interactive_post_author: m.auth_admin_interactive_post_author_scope(),
    interactive_post_review: m.auth_admin_interactive_post_review_scope(),
  };
  const productAction = ({ product, operation }: ProductChange) =>
    (operation === 'grant' ? m.auth_admin_grant : m.auth_admin_revoke)({ product: productNames[product] });
  const states = {
    active: m.auth_admin_active(),
    suspended: m.auth_admin_suspended(),
    deleted: m.auth_admin_deleted(),
    pending: m.auth_admin_pending(),
  };
  const kinds = {
    actor: m.auth_admin_person(),
    automated: m.auth_admin_automated(),
    organization: m.auth_opening_operator_organization(),
  };
  const selected =
    review &&
    ('product' in review
      ? productAction(review)
      : review.operation === 'suspend'
        ? m.auth_admin_suspend()
        : m.auth_admin_reinstate());

  return (
    <div ref={workspace} className="platform-admin-workspace" aria-busy={pending}>
      {!activity && (
        <AuthTaskSection>
          {!review && (
            <form
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                lookup(identity);
              }}
              className="grid gap-2"
            >
              <Field>
                <FieldLabel htmlFor="admin-account">{m.auth_admin_identity()}</FieldLabel>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input
                    ref={lookupInput}
                    id="admin-account"
                    value={identity}
                    maxLength={65}
                    autoComplete="off"
                    spellCheck={false}
                    required
                    disabled={pending}
                    onChange={(event) => {
                      setIdentity(event.target.value);
                      setAccount(null);
                      setReview(null);
                      setReceipt(null);
                      setStatus(null);
                    }}
                  />
                  <Button type="submit" disabled={pending || !identity.trim()}>
                    <Search size={16} aria-hidden="true" />
                    {m.auth_admin_lookup()}
                  </Button>
                </div>
              </Field>
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                disabled={pending}
                onClick={() => lookup(viewerId)}
              >
                {m.auth_admin_self()}
              </Button>
            </form>
          )}
          {status && (
            <ErrorAlert>
              {status === 'missing' ? (
                m.auth_admin_missing()
              ) : status === 'stale' ? (
                <>
                  <p>{m.auth_admin_stale()}</p>
                  <AccountIdentifier accountId={identity} />
                </>
              ) : (
                m.auth_admin_identity()
              )}
            </ErrorAlert>
          )}
          {receipt && !review && (
            <AuthNotice role="status">
              {receipt.productChange && (
                <p className="font-medium">
                  {productNames[receipt.productChange.product]} ·{' '}
                  {receipt.productChange.operation === 'grant' ? m.auth_admin_log_grant() : m.auth_admin_log_revoke()}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-2">
                <span>{m.auth_admin_saved()}</span>
                <AuthIdentifier value={receipt.transactionId} label={m.auth_admin_saved()} />
              </div>
            </AuthNotice>
          )}
          {pending && <p role="status">{m.auth_inventory_loading()}</p>}
          {account && (
            <>
              <div className={review ? 'grid gap-3 rounded-lg border p-4' : 'grid gap-3'}>
                <div className="grid gap-1 text-sm">
                  <h2
                    ref={heading}
                    className={authFocusClass}
                    tabIndex={-1}
                    aria-describedby={review ? 'admin-target admin-change' : 'admin-target'}
                  >
                    {account.handle ? <bdi>@{account.handle}</bdi> : kinds[account.kind]}
                  </h2>
                  {(!account.handle || review) && (
                    <AccountIdentifier accountId={account.accountId} peers={[viewerId]} />
                  )}
                  <p id="admin-target">
                    {account.handle && <>{kinds[account.kind]} · </>}
                    {states[account.state]}
                    {account.fenced && <> · {m.auth_admin_fenced()}</>}
                    {account.governor && <> · {m.auth_admin_governor()}</>}
                  </p>
                </div>
                {review ? (
                  <form
                    className="grid gap-3 border-t pt-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!pending && (!('reason' in review) || review.reason.trim()))
                        void request({
                          ...review,
                          accountId: account.accountId,
                          revision: account.revision,
                          viewerId,
                          key: crypto.randomUUID(),
                        });
                    }}
                  >
                    <h2 id="admin-change">{selected}</h2>
                    {'product' in review ? (
                      <>
                        <p>{review.operation === 'grant' ? m.auth_admin_direct() : m.auth_admin_remove_direct()}</p>
                        {productScope[review.product] && (
                          <p className="text-sm text-muted-foreground">{productScope[review.product]}</p>
                        )}
                      </>
                    ) : (
                      <p>
                        {review.operation === 'suspend' ? m.auth_admin_suspend_notice() : m.auth_admin_reinstate_notice()}
                      </p>
                    )}
                    {'reason' in review && (
                      <Field>
                        <FieldLabel htmlFor="admin-reason">{m.auth_admin_reason()}</FieldLabel>
                        <Textarea
                          id="admin-reason"
                          value={review.reason}
                          disabled={pending}
                          maxLength={500}
                          required
                          onChange={(event) => setReview({ ...review, reason: event.target.value })}
                        />
                      </Field>
                    )}
                    <AuthActions>
                      <Button
                        type="submit"
                        disabled={pending || ('reason' in review && !review.reason.trim())}
                        aria-busy={pending}
                      >
                        {m.auth_admin_confirm()}
                      </Button>
                      <Button variant="outline" disabled={pending} onClick={back}>
                        {m.auth_inventory_cancel()}
                      </Button>
                    </AuthActions>
                  </form>
                ) : (
                  <>
                    <AuthActions>
                      <Button
                        id="admin-account-log"
                        variant="outline"
                        disabled={pending}
                        onClick={() => audit(account.accountId)}
                      >
                        {m.auth_admin_account_log()}
                      </Button>
                      {account.accountId !== viewerId &&
                        !account.governor &&
                        account.state === 'active' &&
                        !account.fenced && (
                          <Button
                            variant="outline"
                            disabled={pending}
                            id="admin-suspend"
                            onClick={() => setReview({ operation: 'suspend', reason: '' })}
                          >
                            {m.auth_admin_suspend()}
                          </Button>
                        )}
                      {account.accountId !== viewerId && account.state === 'suspended' && account.fenced && (
                        <Button
                          variant="outline"
                          disabled={pending}
                          id="admin-reinstate"
                          onClick={() => setReview({ operation: 'reinstate', reason: '' })}
                        >
                          {m.auth_admin_reinstate()}
                        </Button>
                      )}
                    </AuthActions>
                    <h2>{m.auth_admin_grants()}</h2>
                    <ul className="platform-admin-rows">
                      {(Object.keys(productNames) as AdminProduct[]).map((product) => {
                        const granted = account.grants[product];
                        const change: ProductChange = { operation: granted ? 'revoke' : 'grant', product };
                        const available = granted
                          ? product !== 'account_authenticator'
                          : account.kind === 'actor' && account.state === 'active' && !account.fenced;
                        return (
                          <li key={product}>
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                              <div>
                                <p className="font-medium">{productNames[product]}</p>
                                <p className="text-sm text-muted-foreground">
                                  {granted ? m.auth_admin_granted() : m.auth_admin_absent()}
                                </p>
                              </div>
                              {available && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={pending}
                                  id={'admin-' + product}
                                  aria-label={productAction(change)}
                                  onClick={() => setReview(change)}
                                >
                                  {granted ? m.auth_admin_remove() : m.auth_admin_allow()}
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            </>
          )}
        </AuthTaskSection>
      )}
      {!review && !activity && (
        <Button
          id="admin-all"
          className="justify-self-start"
          variant="outline"
          disabled={pending}
          onClick={() => audit(null)}
        >
          <History size={18} aria-hidden="true" />
          {m.auth_admin_all()}
        </Button>
      )}
      {activity && (
        <AuthTaskSection>
          <h2 ref={activityHeading} className={authFocusClass} tabIndex={-1}>
            {target ? m.auth_admin_account_log() : m.auth_admin_all()}
            {target && target === account?.accountId && account.handle && <bdi> · @{account.handle}</bdi>}
          </h2>
          {target && (!account?.handle || account.accountId !== target) && (
            <AccountIdentifier accountId={target} peers={[viewerId]} />
          )}
          <AuthActions>
            <Button variant="outline" disabled={pending} onClick={back}>
              <ArrowLeft size={16} aria-hidden="true" />
              {m.auth_admin_back()}
            </Button>
          </AuthActions>
          {pending && <p role="status">{m.auth_inventory_loading()}</p>}
          {!activity.items.length && <p role="status">{m.auth_admin_empty()}</p>}
          <AdminActivityList
            key={activity.next}
            items={activity.items}
            viewerId={viewerId}
            account={account}
            productNames={productNames}
            locale={locale}
          />
          {activity.items.length > 4 && (
            <AuthActions>
              <Button variant="outline" disabled={pending} onClick={back}>
                <ArrowLeft size={16} aria-hidden="true" />
                {m.auth_admin_back()}
              </Button>
            </AuthActions>
          )}
          {activity.next && (
            <Button variant="outline" disabled={pending} onClick={() => audit(target, activity.next)}>
              {m.auth_inventory_next()}
            </Button>
          )}
        </AuthTaskSection>
      )}
    </div>
  );
}
