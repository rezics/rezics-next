import { SignedOut } from '../sign-in/sign-in-entry.stories';
import { m } from '../../../paraglide/messages.js';
import { button, fill, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Account Site/Language Choice',
  id: 'account-site-language',
};

async function enterDraft(canvasElement: HTMLElement) {
  const email = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#login-email'));
  fill(email, 'reader@example.test');
  await waitFor(() => email.value === 'reader@example.test');
  return email;
}

export const EditableDraft = {
  render: SignedOut.render,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await enterDraft(canvasElement);
  },
};

export const PendingSelection = {
  render: SignedOut.render,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const email = await enterDraft(canvasElement);
    const trigger = await waitFor(() => canvasElement.querySelector<HTMLButtonElement>('header button'));
    const next = document.documentElement.lang === 'ja' ? 'de' : 'ja';
    trigger.click();
    const option = await waitFor(() => document.querySelector<HTMLElement>(`[role=radio][lang="${next}"]`));
    option.click();
    await waitFor(() => button(document.body, m.auth_locale_apply()));
    if (!email.isConnected || email.value !== 'reader@example.test')
      throw new Error('A pending selection must preserve the mounted draft.');
  },
};
