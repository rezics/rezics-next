import { useState } from 'react';
import { AuthPage } from '../../../frame';
import { AuthButton as Button } from '../../../button';
import { m } from '../../../paraglide/messages.js';
import { OrganizationMembershipReturnView } from '../../../organization-membership-return-view';
import type { MembershipHistory } from '../../../organization-membership-return';
import type { MembershipPage } from '../../../organization-membership';
import { OrganizationMembershipRoster } from '../../../routes/organizations.members';
import { AuthStory, authLocale, reviewParameters } from '../../support/auth-story';

export default {
  title: 'Account/Organizations/Membership Browser Return',
  id: 'pages-account-membership-browser-return',
  parameters: reviewParameters,
  decorators: [authLocale],
};

const ready: Extract<MembershipPage, { kind: 'ready' }> = {
  kind: 'ready',
  organizationId: '10000000-0000-4000-8000-000000000001',
  viewer: { accountId: '10000000-0000-4000-8000-000000000002', role: 'owner', leave: 'unavailable' },
  members: { state: 'ready', holders: [], next: null },
};

/** Presentation fixtures reuse the route's roster and generic-history view; no command transport. */
function ReturnStory({
  initialHistory,
  current = 'unavailable',
}: {
  initialHistory: MembershipHistory;
  current?: 'ready' | 'empty' | 'unavailable' | 'denied';
}) {
  const [history, setHistory] = useState(initialHistory);
  const [pending, setPending] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const read = () => {
    if (pending) return;
    setPending(true);
    setTimeout(() => {
      setPending(false);
      setReviewed(true);
    }, 300);
  };
  const page =
    current === 'ready'
      ? {
          ...ready,
          members: {
            state: 'ready' as const,
            next: 'next-page',
            holders: [
              {
                accountId: '10000000-0000-4000-8000-000000000003',
                account: {
                  id: '10000000-0000-4000-8000-000000000003',
                  kind: 'actor' as const,
                  handle: 'reading-companion',
                  displayName: 'International reading companion — 世界の読書会',
                },
                role: 'member' as const,
                actions: { changeRole: 'allowed' as const, remove: 'allowed' as const },
              },
            ],
          },
        }
      : ready;
  return (
    <AuthStory>
      <div className="bg-background text-foreground">
        <AuthPage heading={m.auth_members_heading()}>
          <a href="/security" className="underline underline-offset-4">
            {m.auth_members_back()}
          </a>
          <OrganizationMembershipReturnView history={history} dismiss={() => setHistory([])} />
          <section className="space-y-4" aria-busy={pending}>
            <h2>{m.auth_members_current_heading()}</h2>
            <p>{m.auth_members_recovery_review()}</p>
            <Button type="button" disabled={pending} onClick={read}>
              {m.auth_members_recovery_retry()}
            </Button>
            {pending ? (
              <p role="status">{m.auth_members_loading()}</p>
            ) : reviewed && (current === 'ready' || current === 'empty') ? (
              <OrganizationMembershipRoster
                page={page}
                busy={false}
                pending={true}
                onSelect={() => {}}
                onReload={read}
              />
            ) : (
              <p role="status">{current === 'denied' ? m.auth_members_denied() : m.auth_members_unavailable()}</p>
            )}
          </section>
        </AuthPage>
      </div>
    </AuthStory>
  );
}

export const Unsent = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['unsent']} current="empty" />,
};
export const Unknown = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['unresolved']} />,
};
export const Acknowledged = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['acknowledged']} current="ready" />,
};
export const UnknownThenAcknowledged = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['unresolved', 'acknowledged']} current="ready" />,
};
export const Refused = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['refused']} current="denied" />,
};
export const UnknownThenUnsent = {
  parameters: reviewParameters,
  render: () => <ReturnStory initialHistory={['unresolved', 'unsent']} current="empty" />,
};
