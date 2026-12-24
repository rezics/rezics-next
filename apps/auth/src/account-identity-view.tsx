import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { PrivateAccount } from './private-account';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import type { AccountIdentityState } from './account-identity';

export function AccountIdentitySummary({
  accountId,
  state,
  action,
  retry,
}: {
  accountId: string;
  state: AccountIdentityState;
  action: 'security' | 'delete';
  retry: () => void;
}) {
  const email = state.kind === 'ready' && state.accountId === accountId ? state.email : null;
  return (
    <section className="auth-account-identity" aria-labelledby="auth-account-identity-heading">
      <h2 id="auth-account-identity-heading" className={email && action === 'security' ? 'sr-only' : undefined}>
        {m.auth_account_identity_heading()}
      </h2>
      {!email && (
        <p aria-live="polite">
          {state.kind === 'loading'
            ? m.auth_account_identity_loading()
            : state.kind === 'ready'
              ? m.auth_account_identity_missing()
              : m.auth_account_identity_unavailable()}
        </p>
      )}
      <p id="auth-account-identity-description" className={accountId ? 'auth-account-identity-value' : undefined}>
        {accountId ? (
          action === 'delete' ? (
            m.auth_account_identity_delete_target({ account: email ?? accountId })
          ) : (
            <>
              <PrivateAccount
                accountId={accountId}
                email={email}
                label={email && <span aria-hidden="true">{m.auth_account_identity_heading()}</span>}
                fallback={<bdi dir="ltr">{accountId}</bdi>}
              />
              <span className="mt-1 block text-sm font-normal text-muted-foreground">
                {m.auth_account_identity_security_target()}
              </span>
            </>
          )
        ) : (
          m.auth_account_identity_checking()
        )}
      </p>
      {email ? (
        <details>
          <NativeDisclosureSummary className="auth-disclosure">
            {m.auth_account_identity_details()}
          </NativeDisclosureSummary>
          <p>{m.auth_account_identity_account_id({ accountId })}</p>
        </details>
      ) : null}
      {state.kind === 'unavailable' ? (
        <Button type="button" variant="outline" onClick={retry}>
          {m.auth_account_identity_retry()}
        </Button>
      ) : null}
    </section>
  );
}
