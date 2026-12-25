import { DirectoryExample } from './app-directory-fixture';
import { appDecorator } from './app-journey';
import { apps } from './app-directory-fixture';

export default {
  decorators: [appDecorator('/apps')],
  title: 'Account/Connected Applications/App Directory',
  id: 'pages-account-app-directory',
  component: DirectoryExample,
  parameters: { docs: { story: { inline: false } } },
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
