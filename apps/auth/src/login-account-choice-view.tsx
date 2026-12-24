import { ArrowRight, ChevronRight, UserRoundPlus, Settings2 } from 'lucide-react';
import type { AccountAction, savedAccounts } from './browser-accounts';
import { useState, useLayoutEffect, useRef, type ReactNode } from 'react';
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
  saved,
  onSaved,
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
  saved: Awaited<ReturnType<typeof savedAccounts>>;
  onSaved: (action: AccountAction, target?: string) => void;
  onSwitch: () => void;
  onReview: () => void;
  allowContinue?: boolean;
}) {
  const failure = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const uncertain = choice.kind === 'ready' ? choice.uncertain : choice.review.uncertain;
  useLayoutEffect(() => {
    if (choice.kind === 'unavailable') {
      failure.current?.focus();
      return;
    }
    if (choice.kind === 'ready' && choice.observation === 'selected' && !status.current?.textContent) {
      current.current?.focus();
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
  const review =
    choice.kind !== 'loading' && choice.kind !== 'unavailable' ? (
      <Button
        type="button"
        variant={choice.kind === 'uncertain' ? 'default' : 'ghost'}
        className={choice.kind === 'ready' ? 'justify-self-start text-muted-foreground' : ''}
        disabled={pending}
        onClick={onReview}
      >
        {m.auth_login_review_session()}
      </Button>
    ) : null;
  return (
    <AuthTaskSection aria-busy={pending || choice.kind === 'loading'}>
      <AuthNotice
        ref={status}
        aria-describedby={viewer ? 'login-current' : undefined}
        tabIndex={-1}
        role="status"
        className="gap-2"
      >
        {uncertain ? <p className="font-medium">{m.auth_login_uncertain()}</p> : null}
        {choice.kind === 'loading' ? <p>{m.auth_inventory_loading()}</p> : null}
        {choice.kind === 'ready' && choice.observation === 'changed' ? <p>{m.auth_login_viewer_changed()}</p> : null}
        {choice.kind === 'ready' && choice.observation === 'signed-out' ? (
          <p>{m.auth_login_review_signed_out()}</p>
        ) : null}
        {choice.kind === 'ready' && choice.observation === 'reviewed' ? <p>{m.auth_login_reviewed()}</p> : null}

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
        viewer && (
          <div className="grid gap-4 rounded-2xl bg-muted/60 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div
              id="login-current"
              ref={current}
              tabIndex={-1}
              className="min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <SignInIdentity current account={viewer} />
            </div>
            {allowContinue && loginCanContinue(choice) && (
              <Button size="lg" disabled={pending} onClick={onContinue}>
                {m.auth_login_continue()} <ArrowRight aria-hidden="true" />
              </Button>
            )}
          </div>
        )
      )}
      {children}
      {viewer || saved?.others.length ? (
        <BrowserChoices
          saved={saved}
          current={!!viewer}
          pending={pending}
          onSaved={onSaved}
          onSwitch={onSwitch}
          review={uncertain ? null : review}
        />
      ) : null}
      {uncertain || (choice.kind === 'ready' && !viewer && choice.page.viewer.kind === 'signed-in') ? review : null}
    </AuthTaskSection>
  );
}

function BrowserChoices({
  current,
  review,
  saved,
  pending,
  onSaved,
  onSwitch,
}: {
  current: boolean;
  review: ReactNode;
  saved: Awaited<ReturnType<typeof savedAccounts>>;
  pending: boolean;
  onSaved: (action: AccountAction, target?: string) => void;
  onSwitch: () => void;
}) {
  const [mode, setMode] = useState<'choose' | 'manage' | 'switch'>('choose');
  const manage = mode === 'manage';
  const others = saved?.others ?? [];

  const peers = others.map((row) => row.account_id);
  const canAdd = !!saved?.current && others.length < 4;
  const manageButton = (
    <Button
      variant="ghost"
      aria-pressed={manage}
      className="ms-auto text-muted-foreground"
      disabled={pending}
      onClick={() => setMode(manage ? 'choose' : 'manage')}
    >
      <Settings2 aria-hidden="true" />
      {manage ? m.auth_factor_done() : m.auth_login_manage()}
    </Button>
  );
  return (
    <div className="grid min-w-0 gap-2">
      {others.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{m.auth_login_browser_accounts()}</h2>
          {manageButton}
        </div>
      )}
      {others.length > 0 && (
        <div className="grid min-w-0">
          {others.map((other) =>
            manage || !other.email ? (
              <div
                key={other.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b px-2 py-3 last:border-0 sm:px-4"
              >
                <SignInIdentity account={other} peers={peers} />
                {manage ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={m.auth_security_sign_out() + ' ' + (other.email ?? other.account_id)}
                    onClick={() => onSaved('forget', other.id)}
                  >
                    {m.auth_security_sign_out()}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={m.auth_login_switch_saved() + ' ' + other.account_id}
                    onClick={() => onSaved('select', other.id)}
                  >
                    {m.auth_login_switch_saved()}
                  </Button>
                )}
              </div>
            ) : (
              <Button
                key={other.id}
                variant="ghost"
                aria-label={other.email}
                className="h-auto rounded-none border-0 border-b border-border px-2 py-3 last:border-0 sm:px-4 [&>span]:w-full"
                disabled={pending}
                onClick={() => onSaved('select', other.id)}
              >
                <span className="flex items-center justify-between gap-2">
                  <SignInIdentity account={other} peers={peers} />
                  <ChevronRight aria-hidden="true" className="text-muted-foreground" />
                </span>
              </Button>
            ),
          )}
        </div>
      )}
      {others.length > 0 && manage && review}
      {current && (!manage || !others.length) && (
        <>
          <Button
            variant="outline"
            size="lg"
            disabled={pending}
            aria-expanded={canAdd ? mode === 'switch' : undefined}
            onClick={() => (canAdd ? setMode(mode === 'switch' ? 'choose' : 'switch') : onSwitch())}
          >
            <UserRoundPlus aria-hidden="true" />
            {m.auth_login_switch_account()}
          </Button>
          {mode === 'switch' && (
            <div className="grid gap-3 rounded-xl bg-muted/50 p-4">
              <Button variant="outline" disabled={pending} onClick={onSwitch}>
                {m.auth_login_replace()}
              </Button>
              <div className="grid gap-2 border-t pt-3">
                <Button variant="outline" disabled={pending} onClick={() => onSaved('add')}>
                  {m.auth_login_add_account()}
                </Button>
                <p className="text-sm text-muted-foreground">{m.auth_login_add_help()}</p>
              </div>
            </div>
          )}
        </>
      )}
      {!others.length && review && (
        <div className="flex items-center gap-2">
          {manageButton}
          {manage && review}
        </div>
      )}
    </div>
  );
}
