import { useRef, useState } from 'react';
import { AuthPage } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import type { OrganizationDeletionLoad } from '../../../organization-deletion';
import type { OrganizationDeletionHistoryView } from '../../../organization-deletion-return';
import { OrganizationDeletionReturnView } from '../../../organization-deletion-return-view';
import { AuthStory } from '../../support/auth-story';

export default {
  title: 'Account/Organizations/Delete Organization Return',
  id: 'pages-account-delete-organization-return',
};

function ReturnStory({
  history,
  initialAdvice = null,
}: {
  history: OrganizationDeletionHistoryView;
  initialAdvice?: OrganizationDeletionLoad | null;
}) {
  const [advice, setAdvice] = useState(initialAdvice);
  const [pending, setPending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const readCurrent = () => {
    setPending(true);
    window.setTimeout(() => {
      setAdvice({ kind: 'denied' });
      setPending(false);
    }, 450);
  };
  return (
    <AuthStory>
      <AuthPage heading={m.auth_organization_delete_heading()} returnToSecurity showLeaveNotice={false}>
        <div className="auth-login-form">
          <OrganizationDeletionReturnView
            history={history}
            advice={advice}
            pending={pending}
            readCurrent={readCurrent}
            headingRef={heading}
          />
        </div>
      </AuthPage>
    </AuthStory>
  );
}

export const KnownUnsent = {
  render: () => <ReturnStory history={['unsent']} />,
};

export const DispatchedUnresolved = {
  render: () => <ReturnStory history={['unresolved']} initialAdvice={{ kind: 'unavailable' }} />,
};

export const DispatchedUnresolvedSignedOut = {
  render: () => <ReturnStory history={['unresolved']} initialAdvice={{ kind: 'signed-out' }} />,
};
