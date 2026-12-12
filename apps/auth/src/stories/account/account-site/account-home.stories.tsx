import { useMemo, useState } from 'react';
import { AccountHome } from '../../../account-home-view';
import type { AccountIdentityResult, AccountIdentitySource } from '../../../account-identity';
import { AuthButton } from '../../../button';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { authLocale, button, reviewParameters, waitFor } from '../../support/auth-story';

type IdentityState =
  | 'signed-in'
  | 'without-email'
  | 'signed-out'
  | 'loading'
  | 'denied'
  | 'unavailable'
  | 'recovers-on-retry';
type HomeArgs = { identity: IdentityState };

const presentAccount = {
  kind: 'ready',
  accountId: 'sample-account',
  email: 'reader@example.test',
} satisfies AccountIdentityResult;

const identityResults = {
  'signed-in': presentAccount,
  'without-email': { ...presentAccount, email: null },
  'signed-out': { kind: 'signed-out' },
  denied: { kind: 'denied' },
  unavailable: { kind: 'unavailable' },
} satisfies Record<Exclude<IdentityState, 'loading' | 'recovers-on-retry'>, AccountIdentityResult>;

function AccountHomeExample({ identity }: HomeArgs) {
  const source = useMemo<AccountIdentitySource>(() => {
    if (identity === 'loading') return () => new Promise(() => {});
    if (identity === 'recovers-on-retry') {
      let reads = 0;
      return async () => (++reads === 1 ? identityResults.unavailable : presentAccount);
    }
    return async () => identityResults[identity];
  }, [identity]);
  return (
    <AuthShell>
      <AccountHome source={source} />
    </AuthShell>
  );
}

export default {
  title: 'Account/Account Site/Account Home',
  id: 'account-site-home',
  component: AccountHomeExample,
  parameters: {
    ...reviewParameters,
    docs: {
      story: { inline: false },
      description: {
        component:
          'Choose an identity read outcome to compare which private details and recovery links the account home shows. The fixture supplies the production account home’s identity source. The task links belong to the Auth site. For separate catalogue examples, open [Sign-in](/?path=/story/pages-account-sign-in--signed-out) or [Language choice](/?path=/story/account-site-language--editable-draft).',
      },
    },
  },
  decorators: [authLocale],
  args: { identity: 'signed-in' } satisfies HomeArgs,
  argTypes: {
    identity: {
      control: { type: 'select' },
      options: [
        'signed-in',
        'without-email',
        'signed-out',
        'loading',
        'denied',
        'unavailable',
        'recovers-on-retry',
      ] satisfies IdentityState[],
      description: 'Outcome of the current account identity read.',
    },
  },
};

export const SignedIn = { tags: ['autodocs'] };
export const SignedOut = { args: { identity: 'signed-out' } satisfies HomeArgs };
export const SignedInWithoutEmail = { args: { identity: 'without-email' } satisfies HomeArgs };
export const IdentityLoading = { args: { identity: 'loading' } satisfies HomeArgs };
export const AccessDenied = { args: { identity: 'denied' } satisfies HomeArgs };
export const IdentityUnavailable = { args: { identity: 'unavailable' } satisfies HomeArgs };

export const IdentityRecoversOnRetry = {
  args: { identity: 'recovers-on-retry' } satisfies HomeArgs,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    (await waitFor(() => button(canvasElement, m.auth_home_identity_retry()))).click();
    await waitFor(
      () => canvasElement.querySelector('.auth-account-identity [role="status"]')?.textContent === presentAccount.email,
    );
  },
};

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
  parameters: { controls: { disable: true } },
  render: () => <ReplacementPage />,
};
