import type { StoryContext } from '@storybook/react-vite';
import { useMemo } from 'react';
import { parseAccountData } from '../../../account-data';
import { accountDataMessages } from '../../../account-data-messages';
import { AccountData } from '../../../account-data-view';
import type { AccountDataPorts } from '../../../account-data-session';
import { AuthShell } from '../../../frame';
import { waitFor } from '../../support/auth-story';

type Scenario = 'personal' | 'signed-out' | 'denied' | 'blocked' | 'expired' | 'changed';
const viewer = { kind: 'ready', accountId: 'sample-account', email: 'reader@example.test' } as const;
const at = '2026-12-18T10:00:00.000Z';

function Example({ scenario }: { scenario: Scenario }) {
  const ports = useMemo<AccountDataPorts>(() => {
    let accountChanged = false;
    const other = { ...viewer, accountId: 'second-account', email: 'second.reader@example.test' };
    return {
      identity: async () =>
        scenario === 'signed-out' || scenario === 'denied' ? { kind: scenario } : accountChanged ? other : viewer,
      request: async (input) => {
        if (scenario === 'changed' && !accountChanged) {
          accountChanged = true;
          return { kind: 'changed' };
        }
        if (scenario === 'expired' && input.cursor) return { kind: 'expired' };
        const next = input.category === 'connections' && !input.cursor ? 'a'.repeat(64) : null;
        const items = {
          activity: [{ kind: 'sign_in', at }],
          connections: [
            {
              client_id: input.cursor ? 'city-guide' : 'reader',
              display_name: input.cursor ? 'City guide' : 'Reading companion',
              granted: ['openid'],
              status: 'current',
              reducible: true,
              pending_reduction: false,
            },
          ],
          apps: [
            {
              app_id: '224d88ef-8a7c-4582-bfe7-66a0771bc511',
              client_id: 'app-99f83def-1c42-4cde-b34e-c3f965feef35',
              name: 'Reading companion',
              redirect_uri: 'https://reader.example.com/auth/callback',
              platform: 'web',
              status: 'testing',
              claims: ['profile', 'email'],
              publication: null,
              feedback: null,
            },
          ],
        };
        return parseAccountData(input, {
          file: {
            format: 'rezics-auth',
            version: 1,
            account_id: accountChanged ? other.accountId : viewer.accountId,
            exported_at: at,
            category: input.category,
            has_more: !!next,
            items: items[input.category],
          },
          next,
        });
      },
      download: () => scenario !== 'blocked',
    };
  }, [scenario]);
  return (
    <AuthShell>
      <AccountData key={scenario} {...ports} />
    </AuthShell>
  );
}

export default {
  title: 'Account/Account Site/Account Data',
  id: 'account-site-data',
  component: Example,
  parameters: {
    docs: {
      story: { inline: false },
      description: {
        component:
          'Simulated local downloads. Connected apps has two parts. Try the second part in the expired example to restart from the beginning.',
      },
    },
  },
};

export const Personal = {
  args: { scenario: 'personal' },
  render: ({ scenario }: { scenario: Scenario }, { globals }: StoryContext) => {
    const selected = scenario === 'personal' && globals.visitor === 'guest' ? 'signed-out' : scenario;
    return <Example key={selected} scenario={selected} />;
  },
};
export const RestartAfterFinalPart = {
  tags: ['!dev'],
  globals: { visitor: 'member' },
  args: Personal.args,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const t = accountDataMessages();
    const download = await waitFor(() => canvasElement.querySelector<HTMLButtonElement>('#data-connections-download'));
    const row = download.closest('[role="listitem"]')!;
    async function requestPart(number: number, message: string, nextAction: string) {
      download.click();
      const filename = `rezics-auth-connections-${number}.json`;
      const status = await waitFor(() => {
        const notice = row.querySelector('[role="status"]');
        return notice?.querySelector('code')?.textContent === filename && notice;
      });
      if (!status.textContent?.includes(message) || download.textContent?.trim() !== nextAction)
        throw new Error(`The request for ${filename} must identify its result and the next download.`);
    }
    await requestPart(1, t.requested, t.next(2));
    await requestPart(2, t.finalRequested(2), t.restart);
    await requestPart(1, t.requested, t.next(2));
  },
};
export const ExpiredContinuation = { args: { scenario: 'expired' } };
export const BrowserBlocked = { args: { scenario: 'blocked' } };
export const AccountChanged = { args: { scenario: 'changed' } };
export const SignedOut = { globals: { visitor: 'guest' }, args: { scenario: 'signed-out' } };
export const Denied = { args: { scenario: 'denied' } };
