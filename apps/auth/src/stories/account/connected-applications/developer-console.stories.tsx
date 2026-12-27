import { DeveloperExample } from './developer-console-fixture';
import { appDecorator } from './app-journey';

export default {
  decorators: [appDecorator('/developers')],
  title: 'Account/Connected Applications/Developer Console',
  id: 'pages-account-developer-console',
  component: DeveloperExample,
  parameters: { docs: { story: { inline: false } } },
};

export const MultiplePlatforms = { args: { scenario: 'ready' } };
export const TwoListedClients = { args: { scenario: 'listedPair' } };
export const FirstApp = { args: { scenario: 'empty' } };
export const SignedOut = { name: 'Find the save link generator while signed out', args: { scenario: 'signedOut' } };
export const ChangeWithLostReply = { args: { scenario: 'lost' } };
export const ReviewFeedback = { args: { scenario: 'feedback' } };

export const OrganizationOwner = { args: { scenario: 'organization' } };
export const OrganizationVerification = { args: { scenario: 'verify' } };
export const OrganizationAccessDenied = { args: { scenario: 'denied' } };
export const OrganizationChangedDuringReview = { args: { scenario: 'conflict' } };
