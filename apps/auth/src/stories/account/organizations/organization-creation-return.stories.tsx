import { useState } from 'react';
import { OrganizationCreateReturnView } from '../../../organization-create-return-view';
import { AuthPage } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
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
      <AuthPage heading={m.auth_organization_heading()} returnToSecurity showLeaveNotice={false}>
        <div className="auth-login-form">
          <OrganizationCreateReturnView
            {...props}
            {...(recovered ? { phase: 'acknowledged' as const, adviceReady: true, canRetryRead: false } : {})}
            readRetry={() => setRecovered(true)}
            dismissed={dismissed}
            dismiss={() => setDismissed(true)}
          />
        </div>
      </AuthPage>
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
