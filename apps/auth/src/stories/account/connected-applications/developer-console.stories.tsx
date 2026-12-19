import { useMemo } from 'react';
import { type Client, type developerRequest } from '../../../developer-apps';
import { DeveloperConsole } from '../../../developer-console';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters } from '../../support/auth-story';

const first: Client = {
  app_id: '224d88ef-8a7c-4582-bfe7-66a0771bc511',
  client_id: 'app-99f83def-1c42-4cde-b34e-c3f965feef35',
  name: 'Reading companion',
  platform: 'web',
  redirect_uri: 'https://reader.example.com/auth/callback',
  status: 'published',
};

const clients: Client[] = [
  first,
  {
    ...first,
    client_id: 'app-413164b9-7702-484e-8e88-2276f425c6b8',
    platform: 'desktop',
    redirect_uri: 'http://127.0.0.1:3100/callback',
    status: 'testing',
  },
  {
    ...first,
    client_id: 'app-10dc1265-8b91-42a1-93b5-44c5839e7030',
    platform: 'mobile',
    redirect_uri: 'https://reader.example.com/sign-in/mobile',
    status: 'submitted',
  },
  {
    ...first,
    app_id: '5191f425-efe1-4c49-a107-91da119e0011',
    client_id: 'app-623e635e-607b-4168-85f8-65fddd30e039',
    name: 'Night Train',
    redirect_uri: 'https://train.example.com/sign-in',
    status: 'testing',
  },
];

type Scenario = 'ready' | 'empty' | 'signedOut' | 'lost';
function Example({ scenario }: { scenario: Scenario }) {
  const request = useMemo<typeof developerRequest>(() => {
    let apps = scenario === 'empty' ? [] : clients;
    return async (command) => {
      if (scenario === 'signedOut') return { kind: 'signedOut' };
      if (command.action === 'create') {
        apps = [
          ...apps,
          {
            app_id: command.app_id ?? crypto.randomUUID(),
            client_id: 'app-' + crypto.randomUUID(),
            name: command.name,
            redirect_uri: command.redirect_uri,
            platform: command.platform,
            status: 'testing',
          },
        ];
      } else if (command.action !== 'list') {
        apps = apps.map((row) =>
          row.client_id !== command.client_id
            ? row
            : {
                ...row,
                status: command.action === 'retire' ? 'retired' : 'submitted',
              },
        );
      }
      if (scenario === 'lost' && command.action !== 'list') return { kind: 'unavailable' };
      return { kind: 'ready', inventory: { account_id: 'story-account', apps } };
    };
  }, [scenario]);
  return (
    <AuthShell>
      <DeveloperConsole request={request} />
    </AuthShell>
  );
}

export default {
  title: 'Account/Connected Applications/Developer Console',
  id: 'pages-account-developer-console',
  component: Example,
  parameters: { ...reviewParameters, docs: { story: { inline: false } } },
  decorators: [authLocale],
};

export const MultiplePlatforms = { args: { scenario: 'ready' } };
export const FirstApp = { args: { scenario: 'empty' } };
export const SignedOut = { args: { scenario: 'signedOut' } };
export const ChangeWithLostReply = { args: { scenario: 'lost' } };
