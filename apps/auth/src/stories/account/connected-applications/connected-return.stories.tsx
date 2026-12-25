import { appDecorator } from './app-journey';
import type { ReactNode } from 'react';
import { SecurityPage } from '../../../routes/security';
import { m } from '../../../paraglide/messages.js';
import type { AccountIdentitySource } from '../../../account-identity';
import type { SecurityLoadResult } from '../../../security';
import { AuthStory, storyAccount, populatedInventory, button, waitFor } from '../../support/auth-story';

export default {
  decorators: [appDecorator('/security')],
  title: 'Account/Connected Applications/Revoke Access',
  id: 'pages-account-connected-application-return',
};

const initial: SecurityLoadResult = {
  kind: 'ready',
  accountId: storyAccount,
  sessions: [],
  passkeys: { kind: 'ready', passkeys: [] },
  page: {
    viewer: { account_id: storyAccount, session_id: 'current', client_id: 'login' },
    actions: { change_password: 'allowed', register_passkey: 'allowed', revoke_other_sessions: 'allowed' },
    sessions: { kind: 'ready', rows: [], limit: 64, truncated: false },
    passkeys: { kind: 'ready', rows: [], limit: 32, truncated: false },
  },
};
const identitySource: AccountIdentitySource = async () => ({
  kind: 'ready',
  accountId: storyAccount,
  email: 'reader@example.test',
});

function canvas(children: ReactNode) {
  return <div className="min-h-screen bg-background text-foreground">{children}</div>;
}

export const CurrentReview = {
  name: 'Review access before removal',
  render: () => (
    <AuthStory>
      {canvas(<SecurityPage initial={initial} identitySource={identitySource} inventorySource={populatedInventory} />)}
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const review = await waitFor(() =>
      button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' })),
    );
    review.click();
    await waitFor(() => canvasElement.querySelector('[data-review-scope]'));
  },
};

export const UnknownReturn = {
  name: 'Removal outcome unknown',
  render: () => (
    <AuthStory mode="unknown">
      {canvas(<SecurityPage initial={initial} identitySource={identitySource} inventorySource={populatedInventory} />)}
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const review = await waitFor(() =>
      button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' })),
    );
    review.click();
    (await waitFor(() => button(canvasElement, m.auth_inventory_remove_named({ name: 'Reading companion' })))).click();
    (await waitFor(() => button(canvasElement, m.auth_inventory_remove())))!.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_operation_unknown()));
    const recover = await waitFor(() => button(canvasElement, m.auth_connected_review_current()));
    if (recover.ownerDocument.activeElement !== recover)
      throw new Error('Recovery must keep focus after an unknown response');
  },
};
