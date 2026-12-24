import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { AuthButton as Button } from './button';
import { SignInIdentity } from './sign-in-identity';
import { ErrorAlert } from './alert';
import { AuthActions, AuthNotice, AuthTaskSection } from './auth-task-view';
import { m } from './paraglide/messages.js';
import { loginCanContinue, type LoginAccountChoice } from './login-account-choice';

/** The real route and its mounted stories share the same private account presentation. */
export function LoginAccountChoiceView({
  choice,
  children,
  pending,
  passkeyPending,
  accountPending,
  onContinue,
  onSwitch,
  onReview,
  allowContinue = true,
}: {
  choice: LoginAccountChoice;
  children?: ReactNode;
  pending: boolean;
  passkeyPending: boolean;
  accountPending?: boolean;
  onContinue: () => void;
  onSwitch: () => void;
  onReview: () => void;
  allowContinue?: boolean;
}) {
  const failure = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const uncertain = choice.kind === 'ready' ? choice.uncertain : choice.review.uncertain;
  useLayoutEffect(() => {
    if (choice.kind === 'unavailable') {
      failure.current?.focus();
      return;
    }
    if (
      status.current?.textContent &&
      choice.kind !== 'loading' &&
      (choice.kind !== 'ready' || choice.observation !== 'initial' || choice.mode === 'credentials')
    )
      status.current?.focus();
  }, [choice]);
  const viewer =
    choice.kind === 'ready' && choice.mode === 'current' && choice.page.viewer.kind === 'signed-in'
      ? choice.page.viewer
      : null;
  return (
    <AuthTaskSection aria-busy={pending || choice.kind === 'loading'}>
      <AuthNotice ref={status} tabIndex={-1} role="status" className="gap-2">
        {uncertain ? <p className="font-medium">{m.auth_login_uncertain()}</p> : null}
        {choice.kind === 'loading' ? <p>{m.auth_inventory_loading()}</p> : null}
        {choice.kind === 'ready' && choice.observation === 'changed' ? <p>{m.auth_login_viewer_changed()}</p> : null}
        {choice.kind === 'ready' && choice.observation === 'signed-out' ? (
          <p>{m.auth_login_review_signed_out()}</p>
        ) : null}
        {choice.kind === 'ready' && choice.observation === 'reviewed' ? <p>{m.auth_login_reviewed()}</p> : null}
        {viewer ? <SignInIdentity account={viewer.email ?? viewer.account_id} /> : null}
        {choice.kind === 'ready' && choice.mode === 'credentials' && choice.page.viewer.kind === 'signed-in' ? (
          <p>{m.auth_login_switching()}</p>
        ) : null}
        {choice.kind === 'ready' && choice.page.continuation.requires_sign_in ? (
          <p>{m.auth_login_sign_in_required()}</p>
        ) : null}
        {pending ? (
          <p>
            {accountPending
              ? m.auth_inventory_loading()
              : passkeyPending
                ? m.auth_login_pending_passkey()
                : m.auth_login_pending_password()}
          </p>
        ) : null}
      </AuthNotice>
      {choice.kind === 'unavailable' ? (
        <ErrorAlert ref={failure} tabIndex={-1}>
          {m.auth_login_page_unavailable()}
        </ErrorAlert>
      ) : null}
      {choice.kind === 'unavailable' ? (
        <AuthActions>
          <Button type="button" disabled={pending} onClick={onReview}>
            {m.auth_login_page_retry()}
          </Button>
        </AuthActions>
      ) : (
        <AuthActions>
          {allowContinue && loginCanContinue(choice) ? (
            <Button type="button" disabled={pending} onClick={onContinue}>
              {m.auth_login_continue()}
            </Button>
          ) : null}
          {viewer ? (
            <Button type="button" variant="outline" disabled={pending} onClick={onSwitch}>
              {m.auth_login_switch_account()}
            </Button>
          ) : null}
        </AuthActions>
      )}
      {children}
      {choice.kind !== 'loading' && choice.kind !== 'unavailable' ? (
        <Button
          type="button"
          variant={choice.kind === 'uncertain' ? 'default' : 'ghost'}
          className={choice.kind === 'ready' ? 'justify-self-start text-muted-foreground' : ''}
          disabled={pending}
          onClick={onReview}
        >
          {m.auth_login_review_session()}
        </Button>
      ) : null}
    </AuthTaskSection>
  );
}
