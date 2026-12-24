import { useLayoutEffect, useState } from 'react';
import type { AccountDeletionPage } from '../../../account-deletion-page';
import { DeleteAccountContent } from '../../../routes/account.delete';
import { m } from '../../../paraglide/messages.js';
import { AuthStory, storyAccount, populatedInventory, button, fill, waitFor } from '../../support/auth-story';

export const initial: AccountDeletionPage = {
  kind: 'review',
  accountId: storyAccount,
  email: '読者.長いメールアドレス.reading-companion@example.test',
  handle: 'reader',
  action: 'available',
  policy: 'personal-deletion',
};
type DeletionMode =
  | 'success'
  | 'refused'
  | 'unknown'
  | 'unavailable'
  | 'approval-pending'
  | 'execution-pending'
  | 'unknown-then-refused';
export const page = (mode: DeletionMode = 'success', returning = false, submitted = false) => (
  <AuthStory mode={mode} {...(returning ? { returning: 'delete' as const, returningSubmitted: submitted } : {})}>
    <DeletionReview />
  </AuthStory>
);

export async function submit(canvas: HTMLElement) {
  const input = await waitFor(() => canvas.querySelector<HTMLInputElement>('#account-delete-input'));
  fill(input, m.auth_account_delete_confirmation_phrase());
  const control = await waitFor(() => {
    const target = button(canvas, m.auth_account_delete_submit());
    return target && !target.disabled ? target : null;
  });
  control.click();
}

// Install or clear the synthetic continuation before the page reads it.
function DeletionReview() {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => setReady(true), []);
  return ready ? (
    <DeleteAccountContent
      privacyContact="mailto:privacy@example.test"
      initial={initial}
      inventorySource={populatedInventory}
      source={async () => initial}
    />
  ) : null;
}
