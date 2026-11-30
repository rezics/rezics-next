import { useState } from 'react';
import { AccountHome } from '../../../account-home-view';
import type { AccountIdentityResult, AccountIdentitySource } from '../../../account-identity';
import { AuthButton } from '../../../button';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters } from '../../accounts-operations/story';

export default {
  title: 'Account/Account Site/Account Home',
  id: 'account-site-home',
  parameters: reviewParameters,
  decorators: [authLocale],
};

const presentAccount = {
  kind: 'ready',
  accountId: 'sample-account',
  email: 'reader@example.test',
} satisfies AccountIdentityResult;

function page(source: AccountIdentitySource) {
  return {
    render: () => (
      <AuthShell>
        <AccountHome source={source} />
      </AuthShell>
    ),
  };
}

export const SignedIn = page(async () => presentAccount);
export const SignedOut = page(async () => ({ kind: 'signed-out' }));
export const SignedInWithoutEmail = page(async () => ({ ...presentAccount, email: null }));
export const IdentityLoading = page(() => new Promise(() => {}));
export const AccessDenied = page(async () => ({ kind: 'denied' }));
export const IdentityUnavailable = page(async () => ({ kind: 'unavailable' }));

const firstSource: AccountIdentitySource = async () => ({
  kind: 'ready',
  accountId: 'first-account',
  email: 'first@example.test',
});

function ReplacementPage() {
  const [source, setSource] = useState(() => firstSource);
  const [finish, setFinish] = useState<(() => void) | null>(null);

  function replaceRead() {
    const replacement = Promise.withResolvers<AccountIdentityResult>();
    setSource(() => () => replacement.promise);
    setFinish(() => () => {
      replacement.resolve({ kind: 'ready', accountId: 'replacement-account', email: 'replacement@example.test' });
      setFinish(null);
    });
  }

  return (
    <AuthShell>
      <div className="auth-login-links">
        <AuthButton onClick={replaceRead}>Replace current read</AuthButton>
        {finish ? <AuthButton onClick={finish}>Complete replacement read</AuthButton> : null}
      </div>
      <AccountHome source={source} />
    </AuthShell>
  );
}

export const IdentityReplacement = {
  render: () => <ReplacementPage />,
};
