import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { CircleUserRound } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { AccountIdentitySource, AccountIdentityState } from './account-identity';
import { useAccountHomeIdentity } from './account-home';
import { AccountHomeGuide } from './account-home-guide';
import { useInterfaceLocale } from './locale-observation';
import { AuthButton, authLinkClass } from './button';
import { AuthPage } from './frame';
import { m } from './paraglide/messages.js';

export function AccountHome({ source }: { source?: AccountIdentitySource }) {
  const identity = useAccountHomeIdentity(source);
  return <AccountHomeView {...identity} />;
}

export function AccountHomeView({
  state,
  retry,
  retryFocusVersion,
}: {
  state: AccountIdentityState;
  retry: () => void;
  retryFocusVersion: number;
}) {
  const locale = useInterfaceLocale();
  const status = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (retryFocusVersion > 0) status.current?.focus({ preventScroll: true });
  }, [retryFocusVersion]);

  const identityMessage =
    state.kind === 'loading' ? (
      m.auth_home_identity_loading()
    ) : state.kind === 'ready' ? (
      state.email ? (
        <bdi dir="auto">{state.email}</bdi>
      ) : (
        m.auth_home_identity_missing_email()
      )
    ) : state.kind === 'signed-out' ? (
      m.auth_home_identity_signed_out()
    ) : state.kind === 'denied' ? (
      m.auth_home_identity_denied()
    ) : (
      m.auth_home_identity_unavailable()
    );

  return (
    <AuthPage heading={m.auth_security_rezics_account()}>
      <div className="auth-account-home">
        <section className="auth-account-identity" data-state={state.kind} aria-labelledby="auth-home-identity">
          <h2 id="auth-home-identity" className="flex items-center gap-2">
            <CircleUserRound aria-hidden="true" size={20} />
            {m.auth_home_identity_heading()}
          </h2>
          <p ref={status} className="auth-account-home-status" role="status" tabIndex={-1}>
            {identityMessage}
          </p>
          {state.kind === 'unavailable' ? (
            <AuthButton type="button" variant="outline" onClick={retry}>
              {m.auth_home_identity_retry()}
            </AuthButton>
          ) : null}
          {state.kind === 'ready' ? (
            <>
              <details>
                <NativeDisclosureSummary className="auth-disclosure">
                  {m.auth_home_account_id()}
                </NativeDisclosureSummary>
                <code dir="ltr">{state.accountId}</code>
              </details>
              <a className={authLinkClass('outline', 'w-full')} href="/login">
                {m.auth_login_switch_account()}
              </a>
            </>
          ) : null}
          {state.kind === 'signed-out' || state.kind === 'unavailable' ? (
            <nav className="auth-home-entries" aria-label={m.auth_home_signed_out_heading()}>
              <a className={authLinkClass('default')} href="/login">
                {m.auth_home_sign_in()}
              </a>
              <a className={authLinkClass('outline')} href="/signup">
                {m.auth_home_sign_up()}
              </a>
              <a className={authLinkClass('outline')} href="/recovery">
                {m.auth_home_recovery()}
              </a>
            </nav>
          ) : null}
        </section>
        <AccountHomeGuide locale={locale} />
      </div>
    </AuthPage>
  );
}
