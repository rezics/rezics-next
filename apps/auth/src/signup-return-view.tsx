import { useContext, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { AuthButton as Button, authLinkClass } from './button';
import { ErrorAlert } from './alert';
import { AuthPage } from './frame';
import { AuthActions, AuthNotice, AuthTask, AuthTaskSection } from './auth-task-view';
import { m } from './paraglide/messages.js';
import { RecoverySignInNavigation, WebsiteExit } from './recovery-link';
import { recoveryEntryHref, websiteSignInRequest } from './recovery-navigation';
import { signInTarget } from './sign-in';
import type { RegistrationPage } from './registration-page';
import type { SignupReturnState } from './signup-return';

export function SignupReturnView({
  state,
  page,
  query,
  follow,
  retry,
  acknowledge,
}: {
  state: SignupReturnState;
  page: RegistrationPage;
  query: string;
  follow: (event: MouseEvent<HTMLAnchorElement>) => void;
  retry: () => void;
  acknowledge: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus(), [page.kind, state.status]);

  const summary = state.summary;
  const checking = state.status === 'restoring';
  const unavailable = state.status === 'unavailable' || page.kind === 'unavailable';
  const { websiteOrigins } = useContext(RecoverySignInNavigation);
  const website = websiteSignInRequest(query, websiteOrigins);
  const currentSession = page.kind === 'already-signed-in';
  const title = checking
    ? m.auth_signup_return_checking_heading()
    : unavailable
      ? m.auth_signup_return_unavailable_heading()
      : currentSession
        ? m.auth_signup_return_current_session_heading()
        : summary?.kind === 'created'
          ? m.auth_signup_return_created_heading()
          : m.auth_signup_return_unknown_heading();

  return (
    <AuthPage heading={m.auth_signup_heading()}>
      <AuthTask>
        <AuthTaskSection aria-busy={checking}>
          <h2
            ref={heading}
            tabIndex={-1}
            className="max-w-prose text-base font-medium tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-4"
          >
            {title}
          </h2>
          {checking ? (
            <p className="max-w-prose" role="status">
              {m.auth_signup_return_checking()}
            </p>
          ) : unavailable ? (
            <ErrorAlert className="max-w-prose">{m.auth_signup_return_unavailable_body()}</ErrorAlert>
          ) : currentSession ? (
            <AuthNotice className="max-w-prose">
              <p role="status">
                {state.currentViewerChanged
                  ? m.auth_signup_return_viewer_changed()
                  : m.auth_signup_return_current_session()}
              </p>
            </AuthNotice>
          ) : null}
          {summary ? (
            <AuthNotice className="max-w-prose" role="status">
              {summary.kind === 'created' ? m.auth_signup_return_created_body() : m.auth_signup_return_unknown_body()}
            </AuthNotice>
          ) : null}
          {!checking && unavailable ? (
            <AuthActions>
              <Button onClick={retry}>{m.auth_signup_return_retry_read()}</Button>
            </AuthActions>
          ) : null}
          <nav aria-label={m.auth_signup_sign_in()} className="grid gap-2 sm:flex sm:flex-wrap">
            {!website && !checking && !unavailable && currentSession ? (
              <a className={authLinkClass('default')} href={signInTarget(query, window.location.origin)}>
                {m.auth_signup_return_continue_current()}
              </a>
            ) : null}
            <a
              className={authLinkClass((currentSession && !website) || unavailable || checking ? 'outline' : 'default')}
              href={`/login${query}`}
              onClick={follow}
            >
              {website && currentSession ? m.auth_login_choose() : m.auth_signup_sign_in()}
            </a>
            <a className={authLinkClass('outline')} href={recoveryEntryHref(query, websiteOrigins)} onClick={follow}>
              {m.auth_signup_recovery()}
            </a>
            <WebsiteExit query={query} />
          </nav>
          {!checking && !unavailable && (currentSession || (page.kind === 'registration' && page.actions.register)) ? (
            <div className="border-t pt-3">
              <Button variant="ghost" className="w-full sm:w-auto" onClick={acknowledge}>
                {currentSession ? m.auth_signup_return_acknowledge() : m.auth_signup_return_restart()}
              </Button>
            </div>
          ) : null}
        </AuthTaskSection>
      </AuthTask>
    </AuthPage>
  );
}
