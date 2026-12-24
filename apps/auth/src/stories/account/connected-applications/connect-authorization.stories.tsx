import { readingStepUpTarget, type DeveloperClaim } from '@rezics/auth-contract';
import { useState } from 'react';
import { AuthTask } from '../../../auth-task-view';
import { AuthButton } from '../../../button';
import { ConnectApproval } from '../../../connect-approval';
import { ConnectRequestStatus } from '../../../connect-request';
import type { ConnectReview } from '../../../connect-review';
import { AuthPage, AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';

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

const subject_id = '6abc226c-994e-4ff0-896c-3f5dc895ecd2';
const params = new URLSearchParams({
  client_id: published.client_id,
  redirect_uri: published.redirect_uri,
  scope: 'openid reading_status',
  subject_id,
  response_type: 'code',
  state: 's'.repeat(32),
  nonce: 'n'.repeat(32),
  code_challenge: 'a'.repeat(43),
  code_challenge_method: 'S256',
});
const stepUpHref = readingStepUpTarget(params.toString());

function loginFor(review: ConnectReview) {
  const query = new URLSearchParams(params);
  query.set('redirect_uri', review.redirect_uri);
  query.set('scope', ['openid', ...Object.keys(review.claims)].join(' '));
  if (!review.reading) query.delete('subject_id');
  return '/login?' + new URLSearchParams({ return_to: '/connect/authorize?' + query });
}
const longEmail = 'alexandra.martinez+reading-circle@international-library.example.com';

const scenarios = {
  both: published,
  dense: {
    ...published,
    name: 'International Library Exchange — Reading Companion for University Collections',
    redirect_uri: 'https://reader.example.com/institutions/international-library-exchange/reading-companion/callback',
    email: longEmail,
    reading: { subject_id, step_up: false },
    claims: {
      profile: { name: 'ليلى عادل', preferred_username: 'leila-reads' },
      email: { email: longEmail, email_verified: false },
      reading_status: {
        subject_id,
        subject_type: 'bf:Instance',
        title: 'The Wind in the Willows — An Annotated Edition for the Centenary of the First Publication',
        state: 'reading',
      },
    },
  },
  reading: {
    ...published,
    reading: { subject_id, step_up: false },
    claims: {
      ...published.claims,
      reading_status: { subject_id, subject_type: 'bf:Instance', title: 'The Wind in the Willows', state: 'reading' },
    },
  },
  verify: {
    ...published,
    reading: { subject_id, step_up: true },
    claims: { reading_status: null },
  },
  missingStatus: {
    ...published,
    reading: { subject_id, step_up: false },
    claims: { reading_status: null },
  },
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

function Example({ scenario }: { scenario: keyof typeof scenarios | 'invalid' | 'unavailableReview' | 'unknown' }) {
  const [choice, setChoice] = useState<{ allow: boolean; claims: DeveloperClaim[] } | null>(null);
  const [retried, setRetried] = useState(false);
  const review =
    scenario === 'unavailableReview'
      ? retried
        ? published
        : 'unavailable'
      : scenario === 'invalid' || scenario === 'unknown'
        ? scenario
        : scenarios[scenario];
  return (
    <AuthShell>
      <AuthPage heading={m.auth_consent_heading()}>
        {typeof review === 'string' ? (
          <ConnectRequestStatus state={review} login={loginFor(published)} retry={() => setRetried(true)} />
        ) : choice ? (
          <AuthTask>
            <code dir="ltr">{JSON.stringify(choice)}</code>
            <AuthButton variant="outline" onClick={() => setChoice(null)}>
              {m.auth_login_retry()}
            </AuthButton>
          </AuthTask>
        ) : (
          <ConnectApproval
            key={scenario}
            review={review}
            busy={false}
            stepUpHref={scenario === 'verify' ? stepUpHref : undefined}
            login={loginFor(review)}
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
    docs: {
      story: { inline: false },
      description: {
        component:
          'Choose which details to share. The example shows the local decision without sending it to a service.',
      },
    },
  },
};

export const OptionalProfileAndEmail = { args: { scenario: 'both' } };
export const SingleEditionSnapshot = { args: { scenario: 'reading' } };
export const VerifyToPreview = { args: { scenario: 'verify' } };
export const UnavailableReadingStatus = { args: { scenario: 'missingStatus' } };
export const SignInOnly = { args: { scenario: 'plain' } };
export const UnavailableProfile = { args: { scenario: 'unavailable' } };
export const OwnerTesting = { args: { scenario: 'testing' } };
export const OrganizationTesting = { args: { scenario: 'organizationTesting' } };

export const LongIdentityAndDestination = { args: { scenario: 'dense' } };
export const RejectedScope = { args: { scenario: 'invalid' } };
export const UnnamedReviewRejected = { args: { scenario: 'unavailableReview' } };
export const ApprovalOutcomeUnknown = { args: { scenario: 'unknown' } };
