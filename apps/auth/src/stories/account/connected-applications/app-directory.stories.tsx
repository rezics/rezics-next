import type { DirectoryApp } from '@rezics/auth-contract';
import { AppDirectory } from '../../../app-directory-view';
import type { DirectorySource } from '../../../app-directory';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters } from '../../support/auth-story';

function listing(
  app_id: string,
  name: string,
  platform: DirectoryApp['platform'],
  host: string,
  organization: DirectoryApp['organization'] = null,
): DirectoryApp {
  return {
    app_id,
    name,
    platform,
    organization,
    homepage: `https://${host}/`,
    privacy: `https://${host}/privacy`,
    support: `https://${host}/support`,
  };
}

const apps = [
  listing('322d80a7-e56a-4090-a028-f9376eb1983f', 'Night Train', 'mobile', 'night-train.example.com'),
  listing('6450b173-12ac-4d52-bdc3-997a2c6548fe', 'Reading companion', 'web', 'reader.example.com', {
    organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab',
    handle: 'reader-studio',
  }),
  listing('755a8a62-b8a5-44a2-b7be-0109afc52de1', 'Manuscript workshop', 'desktop', 'workshop.example.com'),
  listing('9304f208-ac30-4321-af44-37b49e73def2', '書架と読書ノート', 'mobile', 'reading-notes.example.com'),
  listing(
    'b927cca5-d169-4d8d-b421-e797e6d44c1c',
    'The independent bookshop and library map',
    'web',
    'discover-independent-bookshops-and-local-libraries.example.com',
    {
      organization_id: '49a32581-62b2-47e1-81e8-fc6fd128c9c9',
      handle: 'coalition-of-independent-booksellers-and-local-libraries',
    },
  ),
];

type Scenario = 'listings' | 'filtered' | 'empty' | 'unavailable';
const scenarios: Record<Scenario, DirectorySource> = {
  listings: async (request) => ({
    apps: 'appId' in request ? apps.filter((app) => app.app_id === request.appId) : apps,
    next: null,
  }),
  filtered: async (request) =>
    'after' in request && request.after
      ? { apps, next: null }
      : { apps: [], next: '201fe831-86a7-4015-a0fd-eb3a203ceec7' },
  empty: async () => ({ apps: [], next: null }),
  unavailable: async () => 'unavailable',
};

function Example({ scenario, query = '' }: { scenario: Scenario; query?: string }) {
  return (
    <AuthShell>
      <AppDirectory key={scenario} query={query} source={scenarios[scenario] ?? scenarios.unavailable} />
    </AuthShell>
  );
}

export default {
  title: 'Account/Connected Applications/App Directory',
  id: 'pages-account-app-directory',
  component: Example,
  parameters: { ...reviewParameters, docs: { story: { inline: false } } },
  decorators: [authLocale],
};

export const ReviewedApps = { args: { scenario: 'listings' } };
const team = '?app_id=' + apps[4]!.app_id;
export const OrganizationApp = { args: { scenario: 'listings', query: team } };
export const PersonalApp = { args: { scenario: 'listings', query: '?app_id=' + apps[0]!.app_id } };
export const UnlistedApp = { args: { scenario: 'empty', query: team } };
export const AppUnavailable = { args: { scenario: 'unavailable', query: team } };
export const InvalidLink = { args: { scenario: 'listings', query: team + '&app_id=' + apps[0]!.app_id } };
export const EmptyPageWithMore = { args: { scenario: 'filtered' } };
export const NoListings = { args: { scenario: 'empty' } };
export const Unavailable = { args: { scenario: 'unavailable' } };
