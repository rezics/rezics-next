import type { GrantedConsent } from '../../../security-inventory';
import { DeveloperSource, publicEntries } from './app-catalogue';
import { useContext } from 'react';
import { type Client, type developerRequest } from '../../../developer-apps';
import { DeveloperConsole } from '../../../developer-console';
import { developerOrganizationTarget } from '@rezics/auth-contract';
import { storyAccount } from '../../support/auth-story';
import { AccountData } from '../../../account-data-view';
import { parseAccountData } from '../../../account-data';
import { AuthShell } from '../../../frame';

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
    name: 'Night Train · International Railway Archive and Reading Room',
    claims: ['email'],
    redirect_uri: 'https://train.example.com/integrations/reading-room/authentication/rezics/sign-in/return',
    status: 'testing',
    publication: null,
  },
];

const reviewed: Client[] = [
  { ...first, status: 'testing', publication: { ...publication, listed: false }, feedback: 'privacy' },
  {
    ...first,
    app_id: '224d88ef-8a7c-4582-bfe7-96a0771bc511',
    client_id: 'app-49d2921a-1ca7-4b54-9954-fc796f29a28c',
    redirect_uri: 'https://reader.example.com/prior',
    status: 'retired',
    publication: { ...publication, listed: false },
    feedback: 'policy',
  },
];

const organization = { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' };
export const organizationApp = '6450b173-12ac-4d52-bdc3-997a2c6548fe';
export const teamPath = developerOrganizationTarget(organization.organization_id);
export function teamScenario(scenario: unknown) {
  return ['organization', 'verify', 'denied', 'conflict'].includes(String(scenario));
}
export type Scenario =
  | 'ready'
  | 'listedPair'
  | 'empty'
  | 'signedOut'
  | 'lost'
  | 'feedback'
  | 'organization'
  | 'verify'
  | 'denied'
  | 'conflict';
export function createCatalogue(scenario: Scenario, refresh: () => void) {
  let version = 1;
  let personal = scenario === 'empty' ? [] : scenario === 'feedback' ? reviewed : clients;
  if (scenario === 'listedPair')
    personal = clients.map((item): Client => (item.platform === 'mobile' ? { ...item, status: 'published' } : item));
  let studio: Client[] = [
    {
      ...first,
      app_id: organizationApp,
      client_id: 'app-5414ed99-bde7-4647-a489-39f5dc588bc0',
      redirect_uri: 'https://reader.example.com/studio/sign-in',
    },
  ];
  const request: typeof developerRequest = async (command) => {
    const team = command.organization_id !== undefined;
    if (command.action !== 'list' && command.account_id !== storyAccount) return { kind: 'denied' };
    if (team && command.organization_id !== organization.organization_id) return { kind: 'denied' };
    if (scenario === 'signedOut' || (team && scenario === 'verify')) return { kind: 'signedOut' };
    if (team && scenario === 'denied') return { kind: 'denied' };
    let apps = team ? studio : personal;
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
              status: command.action === 'retire' ? 'retired' : command.action === 'unlist' ? 'published' : 'submitted',
              publication:
                command.action === 'submit'
                  ? command.publication
                  : row.publication && { ...row.publication, listed: false },
              feedback: null,
            },
      );
    }
    if (command.action !== 'list') {
      if (team) studio = apps;
      else personal = apps;
      refresh();
    }
    if (scenario === 'lost' && command.action !== 'list') return { kind: 'unavailable' };
    const inventory = { account_id: storyAccount, apps };
    return {
      kind: 'ready',
      inventory: team ? { ...inventory, organization, revision: String(version).padStart(43, '0') } : inventory,
    };
  };
  return { request, listings: () => [...publicEntries(personal, null), ...publicEntries(studio, organization)] };
}

function useDeveloperSource() {
  const request = useContext(DeveloperSource);
  if (!request) throw new Error('The developer fixture requires a local catalogue');
  return request;
}
export function DeveloperExample({
  scenario,
  organizationId,
}: {
  scenario: Scenario;
  organizationId?: string | undefined;
}) {
  const request = useDeveloperSource();
  return (
    <AuthShell>
      <DeveloperConsole
        request={request}
        organizationId={organizationId ?? (teamScenario(scenario) ? organization.organization_id : undefined)}
      />
    </AuthShell>
  );
}

export function PersonalData({ connections }: { connections: GrantedConsent[] }) {
  const request = useDeveloperSource();
  return (
    <AuthShell>
      <AccountData
        identity={async () => ({ kind: 'ready', accountId: storyAccount, email: 'reader@example.test' })}
        request={async (input, signal) => {
          const result = await request({ action: 'list' }, signal);
          if (result.kind !== 'ready' || result.inventory.organization) return { kind: 'failed' };
          return parseAccountData(input, {
            file: {
              format: 'rezics-auth',
              version: 1,
              account_id: result.inventory.account_id,
              exported_at: new Date().toISOString(),
              category: input.category,
              has_more: false,
              items:
                input.category === 'apps' ? result.inventory.apps : input.category === 'connections' ? connections : [],
            },
            next: null,
          });
        }}
        download={() => true}
      />
    </AuthShell>
  );
}
