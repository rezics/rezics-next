import { useMemo } from 'react';
import { type Client, type developerRequest } from '../../../developer-apps';
import { DeveloperConsole } from '../../../developer-console';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters } from '../../support/auth-story';

const publication = {
  homepage: 'https://reader.example.com/',
  privacy: 'https://reader.example.com/privacy',
  support: 'https://reader.example.com/support',
  listed: true,
};

const first: Client = {
  publication,
  claims: ['profile', 'email', 'reading_status'],
  feedback: null,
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
    claims: [],
    redirect_uri: 'http://127.0.0.1:3100/callback',
    status: 'testing',
    publication: null,
  },
  {
    ...first,
    client_id: 'app-10dc1265-8b91-42a1-93b5-44c5839e7030',
    platform: 'mobile',
    claims: ['reading_status'],
    redirect_uri: 'https://reader.example.com/sign-in/mobile',
    status: 'submitted',
  },
  {
    ...first,
    app_id: '5191f425-efe1-4c49-a107-91da119e0011',
    client_id: 'app-623e635e-607b-4168-85f8-65fddd30e039',
    name: 'Night Train',
    claims: ['email'],
    redirect_uri: 'https://train.example.com/sign-in',
    status: 'testing',
    publication: null,
  },
];

const reviewed: Client[] = [
  { ...first, status: 'testing', publication: { ...publication, listed: false }, feedback: 'privacy' },
  {
    ...first,
    client_id: 'app-49d2921a-1ca7-4b54-9954-fc796f29a28c',
    redirect_uri: 'https://reader.example.com/prior',
    status: 'retired',
    publication: { ...publication, listed: false },
    feedback: 'policy',
  },
];

const organization = { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' };
type Scenario =
  | 'ready'
  | 'empty'
  | 'signedOut'
  | 'lost'
  | 'feedback'
  | 'organization'
  | 'verify'
  | 'denied'
  | 'conflict';
function Example({ scenario }: { scenario: Scenario }) {
  const team = ['organization', 'verify', 'denied', 'conflict'].includes(scenario);
  const request = useMemo<typeof developerRequest>(() => {
    let version = 1;
    let apps = scenario === 'empty' ? [] : scenario === 'feedback' ? reviewed : clients;
    return async (command) => {
      if (scenario === 'signedOut' || scenario === 'verify') return { kind: 'signedOut' };
      if (scenario === 'denied') return { kind: 'denied' };
      if (team && command.action !== 'list') {
        if (scenario === 'conflict' || command.revision !== String(version).padStart(43, '0'))
          return { kind: 'conflict' };
        version++;
      }
      if (command.action === 'create') {
        apps = [
          ...apps,
          {
            app_id: command.app_id ?? crypto.randomUUID(),
            client_id: 'app-' + crypto.randomUUID(),
            name: command.name,
            claims: command.claims,
            redirect_uri: command.redirect_uri,
            platform: command.platform,
            status: 'testing',
            publication: null,
            feedback: null,
          },
        ];
      } else if (command.action !== 'list') {
        apps = apps.map((row) =>
          row.client_id !== command.client_id
            ? row
            : {
                ...row,
                status:
                  command.action === 'retire' ? 'retired' : command.action === 'unlist' ? 'published' : 'submitted',
                publication:
                  command.action === 'submit'
                    ? command.publication
                    : row.publication && { ...row.publication, listed: false },
                feedback: null,
              },
        );
      }
      if (scenario === 'lost' && command.action !== 'list') return { kind: 'unavailable' };
      const inventory = { account_id: 'story-account', apps };
      return {
        kind: 'ready',
        inventory: team ? { ...inventory, organization, revision: String(version).padStart(43, '0') } : inventory,
      };
    };
  }, [scenario, team]);
  return (
    <AuthShell>
      <DeveloperConsole request={request} organizationId={team ? organization.organization_id : undefined} />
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
export const ReviewFeedback = { args: { scenario: 'feedback' } };

export const OrganizationOwner = { args: { scenario: 'organization' } };
export const OrganizationVerification = { args: { scenario: 'verify' } };
export const OrganizationAccessDenied = { args: { scenario: 'denied' } };
export const OrganizationChangedDuringReview = { args: { scenario: 'conflict' } };
