import type { DeveloperClaim } from '@rezics/auth-contract';
import { useState } from 'react';
import { AuthTask } from '../../../auth-task-view';
import { AuthButton } from '../../../button';
import { ConnectApproval } from '../../../connect-approval';
import type { ConnectReview } from '../../../connect-review';
import { AuthPage, AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { authLocale, reviewParameters } from '../../support/auth-story';

const address = 'reader@example.test';
const published: ConnectReview = {
  client_id: 'app-224d88ef-8a7c-4582-bfe7-66a0771bc511',
  account_id: 'sample-account',
  name: 'Reading companion',
  organization: { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' },
  email: address,
  redirect_uri: 'https://reader.example.com/auth/callback',
  testing: false,
  publication: {
    homepage: 'https://reader.example.com/',
    privacy: 'https://reader.example.com/privacy',
    support: 'https://reader.example.com/help',
    listed: true,
  },
  connected: true,
  until: 2_000_000_000,
  review: 'r'.repeat(43),
  claims: {
    profile: { name: 'Kai Tanaka', preferred_username: 'kai-tanaka' },
    email: { email: address, email_verified: true },
  },
};

const scenarios = {
  both: published,
  plain: { ...published, organization: null, claims: {} },
  unavailable: { ...published, claims: { profile: null, email: { email: address, email_verified: false } } },
  testing: {
    ...published,
    organization: null,
    publication: null,
    testing: true,
    connected: false,
    claims: { profile: { name: 'مكتبة القمر', preferred_username: null } },
  },
  organizationTesting: {
    ...published,
    publication: null,
    testing: true,
    connected: false,
  },
} satisfies Record<string, ConnectReview>;

function Example({ scenario }: { scenario: keyof typeof scenarios }) {
  const [choice, setChoice] = useState<{ allow: boolean; claims: DeveloperClaim[] } | null>(null);
  return (
    <AuthShell>
      <AuthPage heading={m.auth_consent_heading()}>
        {choice ? (
          <AuthTask>
            <code dir="ltr">{JSON.stringify(choice)}</code>
            <AuthButton variant="outline" onClick={() => setChoice(null)}>
              {m.auth_login_retry()}
            </AuthButton>
          </AuthTask>
        ) : (
          <ConnectApproval
            key={scenario}
            review={scenarios[scenario]}
            busy={false}
            login="/login?return_to=%2Fdevelopers"
            decide={(allow, claims) => setChoice({ allow, claims })}
          />
        )}
      </AuthPage>
    </AuthShell>
  );
}

export default {
  title: 'Account/Connected Applications/Sign in with REZICS',
  id: 'pages-account-connect-authorization',
  component: Example,
  parameters: {
    ...reviewParameters,
    docs: {
      story: { inline: false },
      description: {
        component:
          'Choose which details to share. The example shows the local decision without sending it to a service.',
      },
    },
  },
  decorators: [authLocale],
};

export const OptionalProfileAndEmail = { args: { scenario: 'both' } };
export const SignInOnly = { args: { scenario: 'plain' } };
export const UnavailableProfile = { args: { scenario: 'unavailable' } };
export const OwnerTesting = { args: { scenario: 'testing' } };
export const OrganizationTesting = { args: { scenario: 'organizationTesting' } };
