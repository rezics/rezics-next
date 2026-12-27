import { AuthButton as Button } from './button';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { m } from './paraglide/messages.js';
import { OrganizationIdentity } from './organization-identity';
import { membershipId } from './organization-membership';
import type { OrganizationCreatePhase } from './organization-create-return';
import { useId, type Ref } from 'react';

export type OrganizationCreateReturnViewProps = {
  phase: OrganizationCreatePhase;
  history?: 'none' | 'unconfirmed' | 'acknowledged';
  pending?: boolean;
  checkingAdvice?: boolean;
  adviceReady?: boolean;
  dismissed?: boolean;
  dismiss?: () => void;
  handle?: string;
  accountId?: string;
  ownerId?: string;
  canRetryCreation?: boolean;
  accountChecked?: boolean;
  canRetryRead?: boolean;
  signedOut?: boolean;
  readRetry?: () => void;
  creationRetry?: () => void;
  focusRef?: Ref<HTMLDivElement>;
};

export function OrganizationCreateReturnView({
  phase,
  history = 'none',
  pending = false,
  checkingAdvice = false,
  adviceReady = false,
  dismissed = false,
  dismiss,
  handle,
  accountId,
  ownerId,
  canRetryCreation = false,
  accountChecked = false,
  canRetryRead = false,
  signedOut = false,
  readRetry,
  creationRetry,
  focusRef,
}: OrganizationCreateReturnViewProps) {
  const readHelp = useId();
  const retryHelp = useId();
  const dismissalHelp = useId();
  const organizationId = membershipId(accountId) ? accountId : undefined;
  const currentSuccess = phase === 'acknowledged' && Boolean(handle);
  const hasUnknownHistory = history === 'unconfirmed' && !['preflight', 'approval', 'execution'].includes(phase);
  const hasAcknowledgedHistory = history === 'acknowledged';
  const showUnknown =
    history !== 'acknowledged' && (phase === 'unknown' || phase === 'unresumable' || hasUnknownHistory);
  const genericHistory = !currentSuccess && (showUnknown || hasAcknowledgedHistory);
  const view = (() => {
    switch (phase) {
      case 'review':
      case 'refused':
        return null;
      case 'preflight':
        return (
          <Alert role="status">
            <AlertDescription>{m.auth_organization_creation_checking()}</AlertDescription>
          </Alert>
        );
      case 'approval':
        return (
          <Alert role="status">
            <AlertDescription>
              {pending ? m.auth_organization_creation_approving() : m.auth_account_operation_reconfirm()}
            </AlertDescription>
          </Alert>
        );
      case 'execution':
        return (
          <Alert role="status">
            <AlertDescription>{m.auth_organization_creation_sending()}</AlertDescription>
          </Alert>
        );
      case 'unknown':
        return null;
      case 'unavailable':
        return (
          <Alert role="alert">
            <AlertDescription>
              {hasAcknowledgedHistory
                ? m.auth_organization_return_advice_unavailable()
                : m.auth_account_operation_unavailable()}
            </AlertDescription>
          </Alert>
        );
      case 'unresumable':
        return (
          <Alert role="alert">
            <AlertDescription>
              {hasAcknowledgedHistory
                ? m.auth_organization_return_advice_unavailable()
                : m.auth_organization_return_unresumable()}
            </AlertDescription>
          </Alert>
        );
      case 'acknowledged':
        return currentSuccess ? (
          <div className="mt-6 grid gap-4 text-start [overflow-wrap:anywhere]" role="status">
            <p className="text-lg font-semibold">{m.auth_organization_created({ handle: handle! })}</p>
            {ownerId && (
              <OrganizationIdentity
                compareInSecurity
                accountId={ownerId}
                organizationId={organizationId}
                label={m.auth_organization_first_owner()}
              />
            )}
            {organizationId ? (
              <p>
                <a
                  className="underline underline-offset-2"
                  href={`/organizations/members?${new URLSearchParams({ organizationId })}`}
                >
                  {m.auth_members_heading()}
                </a>
              </p>
            ) : null}
          </div>
        ) : null;
    }
  })();

  if (!view && !genericHistory && !canRetryRead && !canRetryCreation && !signedOut) return null;
  return (
    <div ref={focusRef} tabIndex={-1} className="flex flex-col gap-3 outline-none" data-organization-create-return>
      {genericHistory && !dismissed ? (
        <p role="status" className="font-medium">
          {hasAcknowledgedHistory ? m.auth_organization_return_acknowledged() : m.auth_organization_creation_unknown()}
        </p>
      ) : showUnknown && !accountChecked ? (
        <p role="status" className="font-medium">
          {m.auth_organization_return_dismissed_unknown()}
        </p>
      ) : null}
      {checkingAdvice ? (
        <Alert role="status" aria-busy="true">
          <AlertDescription>{m.auth_organization_creation_checking()}</AlertDescription>
        </Alert>
      ) : null}
      {adviceReady ? <p role="status">{m.auth_organization_return_advice_ready()}</p> : null}
      {view}
      {canRetryRead && readRetry ? (
        <div className="grid gap-2">
          {showUnknown ? (
            <p id={readHelp} role="status" className="text-sm text-muted-foreground">
              {accountChecked ? m.auth_organization_return_read_checked() : m.auth_organization_return_read_help()}
            </p>
          ) : null}
          <Button type="button" aria-describedby={showUnknown ? readHelp : undefined} onClick={readRetry}>
            {m.auth_organization_return_read_retry()}
          </Button>
        </div>
      ) : null}
      {canRetryCreation && creationRetry ? (
        <div className="grid gap-2 border-t pt-3">
          <p id={retryHelp} className="text-sm">
            {m.auth_organization_return_creation_retry_help()}
          </p>
          <Button type="button" variant="outline" aria-describedby={retryHelp} onClick={creationRetry}>
            {m.auth_organization_return_creation_retry()}
          </Button>
        </div>
      ) : null}
      {signedOut ? (
        <a className="underline underline-offset-2" href="/login">
          {m.auth_security_sign_in()}
        </a>
      ) : null}
      {genericHistory && !dismissed && dismiss ? (
        <div className="self-start text-sm text-muted-foreground">
          <Button type="button" variant="ghost" aria-describedby={dismissalHelp} onClick={dismiss}>
            {m.auth_organization_return_dismiss()}
          </Button>
          <p className="sr-only" id={dismissalHelp}>
            {m.auth_organization_return_dismiss_help()}
          </p>
        </div>
      ) : null}
    </div>
  );
}
