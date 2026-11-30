import { useState } from 'react';
import { OrganizationCreateReturnView } from '../../../organization-create-return-view';
import { AuthStory, authLocale, reviewParameters } from '../../support/auth-story';
import type { OrganizationCreateReturnViewProps } from '../../../organization-create-return-view';

export default {
  title: 'Account/Organizations/Organization Creation Return',
  id: 'pages-account-organization-creation-return',
  parameters: reviewParameters,
  decorators: [authLocale],
};

function example(props: OrganizationCreateReturnViewProps) {
  return <ReturnExample props={props} />;
}

function ReturnExample({ props }: { props: OrganizationCreateReturnViewProps }) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <AuthStory>
      <main className="auth-login-form mx-auto w-full max-w-2xl p-6">
        <OrganizationCreateReturnView {...props} dismissed={dismissed} dismiss={() => setDismissed(true)} />
      </main>
    </AuthStory>
  );
}

export const PendingApproval = {
  render: () => example({ phase: 'approval', pending: true, history: 'unconfirmed' }),
};

export const PendingExecution = {
  render: () => example({ phase: 'execution', history: 'unconfirmed' }),
};

export const UnknownSameAccount = {
  render: () =>
    example({
      phase: 'unknown',
      history: 'unconfirmed',
      canRetryRead: true,
      canRetryCreation: true,
      readRetry: () => {},
      creationRetry: () => {},
    }),
};

export const SignedOutUnknown = {
  render: () => example({ phase: 'unknown', history: 'unconfirmed', signedOut: true }),
};

export const AccountChanged = {
  name: 'Recovery context replaced',
  render: () => example({ phase: 'unresumable', history: 'unconfirmed', canRetryRead: true, readRetry: () => {} }),
};

export const AcknowledgedReturn = {
  render: () => example({ phase: 'acknowledged', history: 'acknowledged' }),
};

export const AcknowledgedCreation = {
  render: () =>
    example({
      phase: 'acknowledged',
      history: 'acknowledged',
      handle: 'reading-group',
      accountId: '20000000-0000-7000-8000-000000000002',
    }),
};

export const AcknowledgedCheckingAdvice = {
  render: () => example({ phase: 'acknowledged', history: 'acknowledged', pending: true, checkingAdvice: true }),
};

export const AcknowledgedReadFailed = {
  render: () => example({ phase: 'unavailable', history: 'acknowledged', canRetryRead: true, readRetry: () => {} }),
};

export const AcknowledgedSignedOut = {
  render: () => example({ phase: 'acknowledged', history: 'acknowledged', signedOut: true }),
};

export const AcknowledgedContextReplaced = {
  render: () => example({ phase: 'unresumable', history: 'acknowledged', canRetryRead: true, readRetry: () => {} }),
};

export const AcknowledgedAdviceRecovered = {
  render: () => example({ phase: 'acknowledged', history: 'acknowledged', adviceReady: true }),
};
