import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Bell } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { HomeIdentitySource, HomeIdentityState } from './account-identity';
import { useAccountHomeIdentity } from './account-home';
import { PrivateAccount } from './private-account';
import { AccountHomeGuide } from './account-home-guide';
import { activityMessages } from './activity-messages';
import { AuthNotice, authFocusClass } from './auth-task-view';
import { useInterfaceLocale } from './locale-observation';
import { AuthButton, authLinkClass } from './button';
import { AuthPage } from './frame';
import { m } from './paraglide/messages.js';

export function AccountHome({ source }: { source?: HomeIdentitySource | undefined }) {
  const identity = useAccountHomeIdentity(source);
  return <AccountHomeView {...identity} />;
}

export function AccountHomeView({
  state,
  retry,
  retryFocusVersion,
}: {
  state: HomeIdentityState;
  retry: () => void;
  retryFocusVersion: number;
}) {
  const locale = useInterfaceLocale();
  const activity = activityMessages(locale);
  const status = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (retryFocusVersion > 0) status.current?.focus({ preventScroll: true });
  }, [retryFocusVersion]);

  const identityMessage =
    state.kind === 'loading' ? (
      m.auth_home_identity_loading()
    ) : state.kind === 'ready' ? (
      <PrivateAccount
        accountId={state.accountId}
        email={state.email}
        label={<span aria-hidden="true">{m.auth_home_identity_heading()}</span>}
        fallback={m.auth_home_identity_missing_email()}
      />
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
          <h2 id="auth-home-identity" className={state.kind === 'ready' ? 'sr-only' : undefined}>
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
              {state.unreviewed === true ? (
                <AuthNotice role="alert" className="mb-2 border border-primary/30 bg-primary/5 p-0">
                  <a
                    href="/activity"
                    className={authFocusClass + ' grid min-h-11 gap-2 rounded-lg px-3 py-3 hover:bg-muted'}
                  >
                    <span className="flex items-start gap-2 font-medium">
                      <Bell size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      {activity.unreviewed}
                    </span>
                    <span className="underline underline-offset-4">{activity.reviewActivity}</span>
                  </a>
                </AuthNotice>
              ) : null}
              {state.governor ? (
                <a className={authLinkClass('outline')} href="/admin">
                  {m.auth_admin_heading()}
                </a>
              ) : null}
              <a className={authLinkClass('outline')} href="/login">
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
