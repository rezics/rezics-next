import { ArrowRight, ChevronRight, UserRoundPlus, Settings2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogClose, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { AuthDepartureDialog } from './auth-departure-dialog';
import { authDeparturePanelClass } from './auth-departure-content';
import type { AccountAction, savedAccounts } from './browser-accounts';
import { useState, useLayoutEffect, useRef, type ReactNode } from 'react';
import { AuthButton as Button } from './button';
import { SignInIdentity, signInLabel } from './sign-in-identity';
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
  socialPending,
  onContinue,
  loadingSaved,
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
  socialPending?: string | undefined;
  onContinue: () => void;
  loadingSaved: boolean;
  saved: Awaited<ReturnType<typeof savedAccounts>> | undefined;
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
      ? { ...choice.page.viewer, profile: saved?.profile }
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
  const savedFirst = choice.kind === 'ready' && choice.observation === 'initial' && !viewer;
  const browserAccounts = (
    <>
      {loadingSaved && <AuthNotice role="status">{m.auth_inventory_loading()}</AuthNotice>}
      {saved === null && (
        <AuthNotice role="status">
          <p>{m.auth_login_saved_failed()}</p>
          <Button variant="link" className="justify-self-start px-0" disabled={pending} onClick={onReview}>
            {m.auth_login_retry()}
          </Button>
        </AuthNotice>
      )}
      {viewer || saved?.others.length ? (
        <BrowserChoices
          saved={saved ?? null}
          current={viewer}
          loading={loadingSaved}
          failed={saved === null}
          pending={pending}
          onSaved={onSaved}
          onSwitch={onSwitch}
          review={uncertain || saved === null ? null : review}
        />
      ) : null}
    </>
  );
  return (
    <AuthTaskSection aria-busy={pending || choice.kind === 'loading'}>
      <AuthNotice
        ref={status}
        aria-describedby={viewer ? 'login-current' : undefined}
        tabIndex={-1}
        role="status"
        className="gap-2"
      >
        {uncertain ? (
          <p className="font-medium">
            {uncertain === 'saved' ? m.auth_login_saved_unknown() : m.auth_login_uncertain()}
          </p>
        ) : null}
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
        {pending && choice.kind !== 'loading' ? (
          <p>
            {socialPending
              ? m.auth_social_pending({ provider: socialPending })
              : accountPending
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
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 px-2 py-3 sm:px-4">
            <div
              id="login-current"
              ref={current}
              tabIndex={-1}
              className="min-w-0 grow-[999] rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <SignInIdentity current account={viewer} />
            </div>
            {allowContinue && loginCanContinue(choice) && (
              <Button className="grow" size="lg" disabled={pending} onClick={onContinue}>
                {m.auth_login_continue()} <ArrowRight aria-hidden="true" />
              </Button>
            )}
          </div>
        )
      )}
      {savedFirst && browserAccounts}
      {children}
      {!savedFirst && browserAccounts}
      {uncertain || (choice.kind === 'ready' && !viewer && choice.page.viewer.kind === 'signed-in') ? review : null}
    </AuthTaskSection>
  );
}

function BrowserChoices({
  current,
  loading,
  failed,
  review,
  saved,
  pending,
  onSaved,
  onSwitch,
}: {
  current: Parameters<typeof SignInIdentity>[0]['account'] | null;
  loading: boolean;
  failed: boolean;
  review: ReactNode;
  saved: Awaited<ReturnType<typeof savedAccounts>>;
  pending: boolean;
  onSaved: (action: AccountAction, target?: string) => void;
  onSwitch: () => void;
}) {
  const switchTitle = useRef<HTMLHeadingElement>(null);
  const [manage, setManage] = useState(false);
  const [forget, setForget] = useState<string>();
  const cancelTarget = useRef<HTMLButtonElement>(null);
  const others = saved?.others ?? [];

  const peers = [...others, ...(current ? [current] : [])].map((row) => row.account_id);
  const target = others.find((row) => row.id === forget);
  const canAdd = !!saved?.current && others.length < 4;
  const switchLabel = canAdd ? m.auth_login_add_account() : m.auth_login_switch_account();
  const manageButton = (
    <Button
      variant="ghost"
      aria-pressed={manage}
      className="ms-auto text-muted-foreground"
      disabled={pending}
      onClick={() => setManage(!manage)}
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
            manage || (!other.email && !other.profile?.preferred_username) ? (
              <div
                key={other.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b px-2 py-2.5 last:border-0 sm:px-4"
              >
                <SignInIdentity account={other} peers={peers} />
                {manage ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={m.auth_security_sign_out() + ' ' + signInLabel(other)}
                    onClick={(event) => {
                      cancelTarget.current = event.currentTarget;
                      setForget(other.id);
                    }}
                  >
                    {m.auth_security_sign_out()}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={m.auth_login_switch_saved() + ' ' + signInLabel(other)}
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
                className="h-auto rounded-none border-0 border-b border-border px-2 py-2.5 last:border-0 sm:px-4 [&>span]:w-full"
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

      {target && (
        <AuthDepartureDialog
          open
          finalFocus={cancelTarget}
          title={m.auth_security_sign_out()}
          description={
            <span className="grid gap-3">
              <SignInIdentity account={target} peers={peers} />
              {m.auth_login_forget_help()}
            </span>
          }
          stayLabel={m.auth_inventory_cancel()}
          leaveLabel={m.auth_security_sign_out()}
          onStay={() => setForget(undefined)}
          onLeave={() => {
            setForget(undefined);
            onSaved('forget', target.id);
          }}
        />
      )}
      {current &&
        !manage &&
        (saved?.current || failed ? (
          <Dialog>
            <DialogTrigger
              render={<Button variant="ghost" size="lg" disabled={pending} className="justify-start px-2 sm:px-4" />}
            >
              <span className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted">
                  <UserRoundPlus aria-hidden="true" className="size-5" />
                </span>{' '}
                {switchLabel}
              </span>
            </DialogTrigger>
            <DialogContent initialFocus={switchTitle} className={authDeparturePanelClass} showCloseButton={false}>
              <DialogTitle ref={switchTitle} tabIndex={-1} className="outline-none">
                {m.auth_login_switch_account()}
              </DialogTitle>
              <SignInIdentity current account={current} peers={peers} />
              {!failed && (
                <div className="grid gap-2 border-t pt-4">
                  <p className="text-sm text-muted-foreground">
                    {canAdd ? m.auth_login_add_help() : m.auth_login_saved_full()}
                  </p>
                  {canAdd && (
                    <Button disabled={pending} size="lg" onClick={() => onSaved('add')}>
                      {m.auth_login_add_account()}
                    </Button>
                  )}
                </div>
              )}
              <div className="grid gap-2 border-t pt-4">
                <p className="text-sm text-muted-foreground">{m.auth_login_replace_help()}</p>
                <Button variant="outline" disabled={pending} size="lg" onClick={onSwitch}>
                  {m.auth_login_replace()}
                </Button>
              </div>
              <DialogClose render={<Button variant="ghost" />}>{m.auth_inventory_cancel()}</DialogClose>
            </DialogContent>
          </Dialog>
        ) : (
          <Button variant="outline" size="lg" disabled={pending || loading} onClick={onSwitch}>
            <span className="flex items-center justify-center gap-2">
              <UserRoundPlus aria-hidden="true" /> {switchLabel}
            </span>
          </Button>
        ))}
      {(!others.length || manage) && review}
    </div>
  );
}
