import type { StoryContext } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { AccountHome } from '../../../account-home-view';
import type { HomeIdentityResult, HomeIdentitySource } from '../../../account-identity';
import { AuthButton } from '../../../button';
import { AuthShell } from '../../../frame';
import { readerAccount, storyAccount } from '../../support/auth-story';
import { AppJourney } from '../connected-applications/app-journey';
import { ActivityExample } from '../security/activity-example';

type IdentityState =
  | 'signed-in'
  | 'new-activity'
  | 'without-email'
  | 'signed-out'
  | 'loading'
  | 'denied'
  | 'unavailable'
  | 'recovers-on-retry';
type HomeArgs = { identity: IdentityState };

const presentAccount = {
  kind: 'ready',
  accountId: storyAccount,
  email: readerAccount.email,
  unreviewed: false,
} satisfies HomeIdentityResult;

const identityResults = {
  'signed-in': presentAccount,
  'new-activity': { ...presentAccount, unreviewed: true },
  'without-email': { ...presentAccount, email: null },
  'signed-out': { kind: 'signed-out' },
  denied: { kind: 'denied' },
  unavailable: { kind: 'unavailable' },
} satisfies Record<Exclude<IdentityState, 'loading' | 'recovers-on-retry'>, HomeIdentityResult>;

function AccountHomeExample({ identity: initial }: HomeArgs) {
  const [identity, setIdentity] = useState(initial);
  const source = useMemo<HomeIdentitySource>(() => {
    if (identity === 'loading') return () => new Promise(() => {});
    if (identity === 'recovers-on-retry') {
      let reads = 0;
      return async () => (++reads === 1 ? identityResults.unavailable : presentAccount);
    }
    return async () => identityResults[identity];
  }, [identity]);
  const home = (
    <AuthShell>
      <AccountHome source={source} />
    </AuthShell>
  );
  if (identity !== 'signed-in' && identity !== 'new-activity' && identity !== 'signed-out') return home;
  return (
    <AppJourney
      start="/"
      scenario={identity === 'signed-out' ? 'signedOut' : 'ready'}
      activity={identity === 'new-activity' ? <ActivityExample onReviewed={() => setIdentity('signed-in')} /> : null}
    >
      {home}
    </AppJourney>
  );
}

export default {
  title: 'Account/Account Site/Account Home',
  id: 'account-site-home',
  component: AccountHome,
  render: (args: { identity: IdentityState | 'visitor' }, { globals }: StoryContext) => {
    const identity = args.identity === 'visitor' ? (globals.visitor === 'guest' ? 'signed-out' : 'signed-in') : args.identity;
    return <AccountHomeExample key={identity} identity={identity} />;
  },
  parameters: {
    docs: {
      story: { inline: false },
      description: {
        component:
          'Switch visitors in the toolbar. Choose an identity outcome in Controls to inspect a specific recovery. The task groups link to Security, the developer console and localized website settings. Try Retry in the recoverable example or compare [Account security](./?path=/story/pages-account-account-security--owner).',
      },
    },
  },
  args: { identity: 'visitor' },
  argTypes: {
    source: { control: false },
    identity: {
      control: { type: 'select' },
      options: [
        'visitor',
        'signed-in',
        'new-activity',
        'without-email',
        'signed-out',
        'loading',
        'denied',
        'unavailable',
        'recovers-on-retry',
      ] satisfies (IdentityState | 'visitor')[],
      description: 'Outcome of the current account identity read.',
    },
  },
};

export const SignedIn = { name: 'Account overview', tags: ['autodocs'] };
export const NewActivity = { globals: { visitor: 'member' }, args: { identity: 'new-activity' } satisfies HomeArgs };
export const SignedOut = { globals: { visitor: 'guest' } };
export const SignedInWithoutEmail = { globals: { visitor: 'member' }, args: { identity: 'without-email' } satisfies HomeArgs };
export const IdentityLoading = { args: { identity: 'loading' } satisfies HomeArgs };
export const AccessDenied = { args: { identity: 'denied' } satisfies HomeArgs };
export const IdentityUnavailable = { args: { identity: 'unavailable' } satisfies HomeArgs };

export const IdentityRecoversOnRetry = { args: { identity: 'recovers-on-retry' } satisfies HomeArgs };

const firstSource: HomeIdentitySource = async () => ({
  kind: 'ready',
  accountId: 'first-account',
  email: 'first@example.test',
  unreviewed: true,
});

function ReplacementPage() {
  const [source, setSource] = useState(() => firstSource);
  const [finish, setFinish] = useState<(() => void) | null>(null);

  function replaceRead() {
    const replacement = Promise.withResolvers<HomeIdentityResult>();
    setSource(() => () => replacement.promise);
    setFinish(() => () => {
      replacement.resolve({
        kind: 'ready',
        accountId: 'replacement-account',
        email: 'replacement@example.test',
        unreviewed: false,
      });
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
