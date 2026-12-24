import { useState } from 'react';
import { OrganizationCreateReturnView } from '../../../organization-create-return-view';
import { AuthStory } from '../../support/auth-story';
import type { OrganizationCreateReturnViewProps } from '../../../organization-create-return-view';

export default {
  title: 'Account/Organizations/Organization Creation Return',
  id: 'pages-account-organization-creation-return',
};

function example(props: OrganizationCreateReturnViewProps) {
  return <ReturnExample props={props} />;
}

function ReturnExample({ props }: { props: OrganizationCreateReturnViewProps }) {
  const [dismissed, setDismissed] = useState(false);
  const [recovered, setRecovered] = useState(false);
  return (
    <AuthStory>
      <main className="auth-login-form mx-auto w-full max-w-2xl p-6">
        <OrganizationCreateReturnView
          {...props}
          {...(recovered ? { phase: 'acknowledged' as const, adviceReady: true, canRetryRead: false } : {})}
          readRetry={() => setRecovered(true)}
          dismissed={dismissed}
          dismiss={() => setDismissed(true)}
        />
      </main>
    </AuthStory>
  );
}

export const SignedOutUnknown = {
  render: () => example({ phase: 'unknown', history: 'unconfirmed', signedOut: true }),
};

export const AccountChanged = {
  name: 'Recovery context replaced',
  render: () => example({ phase: 'unresumable', history: 'unconfirmed' }),
};

export const AcknowledgedReadFailed = {
  render: () => example({ phase: 'unavailable', history: 'acknowledged', canRetryRead: true }),
};
