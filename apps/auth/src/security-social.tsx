import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { AccountIdentifier, PrivateAccount } from './private-account';
import { ErrorAlert } from './alert';
import { AuthNotice } from './auth-task-view';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import type { AuthenticatorLease } from './security-authenticator-view';
import { SecurityActionReview } from './security-target-review';
import { signInTarget } from './sign-in';
import {
  changeSocialLink,
  consumeAttempt,
  linkIntent,
  linkSection,
  readSocialInventory,
  providerReview,
  rememberProviderReview,
  socialProviders,
  socialReturn,
  startSocial,
  type LinkIntent,
  type SocialInventory,
  type SocialProvider,
} from './social';

const transport = { read: readSocialInventory, change: changeSocialLink, start: startSocial };
export type SocialTransport = typeof transport;
type Review = { provider: SocialProvider; unlink: boolean };
type Outcome = Awaited<ReturnType<typeof changeSocialLink>>;
const label = (provider: SocialProvider) => ({ provider: socialProviders[provider].name });
const command = ({ provider, unlink }: Review) => (unlink ? m.auth_social_unlink : m.auth_social_link)(label(provider));

export function SecuritySocial({
  accountId,
  email,
  protectedAccount,
  disabled,
  source = transport,
  begin,
  navigate,
  visibility,
  refreshSessions,
}: {
  accountId: string;
  email: string | null;
  protectedAccount: boolean;
  disabled: boolean;
  source?: SocialTransport | undefined;
  begin: () => AuthenticatorLease | null;
  navigate: (url?: string) => void;
  visibility: (visible: boolean) => void;
  refreshSessions: (held: AuthenticatorLease) => Promise<void>;
}) {
  const [inventory, setInventory] = useState<SocialInventory | null>();
  const [intent, setIntent] = useState<LinkIntent | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [stepUp, setStepUp] = useState<SocialProvider | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState(false);
  const lease = useRef<AuthenticatorLease | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const section = useRef<HTMLElement>(null);
  const restore = useRef(false);
  const busy = useRef(false);

  function showResult(outcome: Outcome, provider: SocialProvider) {
    if (outcome === 'linked') setNotice(m.auth_social_linked(label(provider)));
    else if (outcome === 'unlinked') setNotice(m.auth_social_unlinked(label(provider)));
    else if (outcome === 'step-up') setStepUp(provider);
    else setError(outcome === 'unknown' ? m.auth_social_unknown() : m.auth_social_denied());
  }

  async function finishLink(search: string) {
    const attempt = socialReturn('link', search);
    if (!attempt || !consumeAttempt(attempt) || attempt.action !== 'link' || attempt.accountId !== accountId)
      return setError(m.auth_social_denied());
    try {
      window.history.replaceState(window.history.state, '', '/security#' + linkSection);
    } catch {
      // The consumed flow cannot run again even when history is read-only.
    }
    setIntent({ provider: attempt.provider, query: attempt.query });
    if (search === '?social=error') return setError(m.auth_social_failure());
    const held = begin();
    if (!held) return setError(m.auth_social_denied());
    setPending(true);
    const result = await source.change({ provider: attempt.provider, flow: attempt.flow }, held.signal);
    if (!held.isCurrent()) return;
    held.finish();
    setPending(false);
    showResult(result, attempt.provider);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function enter() {
      await Promise.resolve();
      if (signal.aborted) return;
      if (!refresh) {
        const search = window.location.search;
        if (search === '?social=link' || search === '?social=error') await finishLink(search);
        else if (window.location.hash === '#' + linkSection) setIntent(linkIntent(true));
        else setIntent(providerReview(accountId));
      }
      if (signal.aborted) return;
      const result = await source.read(accountId, signal);
      if (!signal.aborted) setInventory(result);
    }
    void enter();
    return () => controller.abort();
  }, [source, accountId, refresh]);

  const providers = inventory?.providers.filter((provider) => !inventory.linked.includes(provider)) ?? [];
  const visible = !!(
    providers.length ||
    inventory?.linked.length ||
    error ||
    notice ||
    stepUp ||
    intent ||
    inventory === null
  );
  useLayoutEffect(() => {
    visibility(visible);
    return () => visibility(false);
  }, [visible, visibility]);
  useLayoutEffect(() => {
    if (restore.current && !review && !disabled) {
      restore.current = false;
      trigger.current?.focus();
    } else if (
      !review &&
      !disabled &&
      inventory !== undefined &&
      (notice || error || stepUp || intent || refresh || window.location.hash === '#' + linkSection)
    ) {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [review, notice, error, stepUp, intent, inventory, refresh]);

  function select(origin: HTMLElement, next: Review) {
    if (disabled || lease.current || !inventory) return;
    const held = begin();
    if (!held) return;
    lease.current = held;
    trigger.current = origin;
    setNotice('');
    setError('');
    setReview(next);
  }

  function close() {
    lease.current?.finish();
    lease.current = null;
    setReview(null);
  }

  async function confirm() {
    const held = lease.current;
    if (!review || !held?.isCurrent() || busy.current) return;
    busy.current = true;
    setPending(true);
    const { provider, unlink } = review;
    const result = unlink
      ? await source.change({ provider, accountId }, held.signal)
      : await source.start(
          { action: 'link', accountId, provider, query: intent?.query ?? '' },
          held.isCurrent,
          held.signal,
        );
    if (!held.isCurrent()) return;
    if (unlink && (result === 'unlinked' || result === 'unknown')) await refreshSessions(held);
    if (!held.isCurrent()) return;
    busy.current = false;
    setPending(false);
    close();
    if (typeof result !== 'string') return navigate(result.url);
    if (!unlink && result === 'unknown') setError(m.auth_social_failure());
    else showResult(result, provider);
    if (result !== 'step-up') reload();
  }

  function reload() {
    setInventory(undefined);
    setRefresh((n) => n + 1);
  }

  if (!visible) return null;
  const resume = intent ? signInTarget(intent.query) : '/security';
  return (
    <section ref={section} id={linkSection} tabIndex={-1} aria-labelledby="social-heading">
      <h2 id="social-heading">{m.auth_social_heading()}</h2>
      {notice && <AuthNotice role="status">{notice}</AuthNotice>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {protectedAccount && <p>{m.auth_social_standard()}</p>}
      {stepUp ? (
        <div className="grid justify-items-start gap-2">
          <p>{m.auth_security_step_up_advice()}</p>
          <Button
            disabled={disabled}
            onClick={() => {
              rememberProviderReview({ provider: stepUp, query: intent?.query ?? '' }, accountId);
              navigate();
            }}
          >
            {m.auth_security_other_sessions_step_up_action()}
          </Button>
        </div>
      ) : pending || inventory === undefined ? (
        <p role="status">{m.auth_inventory_loading()}</p>
      ) : inventory === null ? (
        <div className="grid justify-items-start gap-2">
          <ErrorAlert>{m.auth_security_checkup_unavailable()}</ErrorAlert>
          <Button disabled={disabled} variant="outline" onClick={reload}>
            {m.auth_login_retry()}
          </Button>
        </div>
      ) : (
        <>
          {inventory.linked.map((provider) => (
            <div key={provider} className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-medium">
                <CircleCheck size={16} aria-hidden="true" />
                {socialProviders[provider].name}
              </span>
              <Button
                variant="outline"
                disabled={disabled}
                aria-label={m.auth_social_unlink(label(provider))}
                onClick={(event) => select(event.currentTarget, { provider, unlink: true })}
              >
                {m.auth_social_disconnect()}
              </Button>
            </div>
          ))}
          {!protectedAccount && providers.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {providers.map((provider) => {
                const next = { provider, unlink: false };
                return (
                  <Button
                    key={provider}
                    variant={intent?.provider === provider ? 'default' : 'outline'}
                    disabled={disabled}
                    onClick={(event) => select(event.currentTarget, next)}
                  >
                    {command(next)}
                  </Button>
                );
              })}
            </div>
          )}
        </>
      )}
      {review && !pending && (
        <SecurityActionReview
          title={command(review)}
          confirmLabel={command(review)}
          consequence={(review.unlink ? m.auth_social_remove : m.auth_social_review)(label(review.provider))}
          confirm={confirm}
          cancel={() => {
            if (busy.current) return;
            restore.current = true;
            close();
          }}
        >
          <PrivateAccount
            accountId={accountId}
            email={email}
            label={m.auth_account_identity_heading()}
            fallback={<AccountIdentifier accountId={accountId} />}
          />
        </SecurityActionReview>
      )}
      {resume !== '/security' && !disabled && (
        <a href={resume} className="inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4">
          {m.auth_social_resume()}
        </a>
      )}
    </section>
  );
}
