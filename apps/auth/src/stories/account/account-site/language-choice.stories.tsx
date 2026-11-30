import { useState } from 'react';
import { AuthPage, AuthShell } from '../../../frame';
import { observeLocaleComponent } from '../../../locale-observation';
import { m } from '../../../paraglide/messages.js';
import { authLocale, button, reviewParameters, waitFor } from '../../accounts-operations/story';

export default {
  title: 'Account/Account Site/Language Choice',
  id: 'account-site-language',
  parameters: reviewParameters,
  decorators: [authLocale],
};

const ShellWithDraft = observeLocaleComponent(function ShellWithDraft() {
  const [draft, setDraft] = useState('reader@example.test');
  return (
    <AuthShell>
      <AuthPage heading={m.auth_login_heading()}>
        <label htmlFor="language-story-draft">{m.auth_login_email()}</label>
        <input
          id="language-story-draft"
          type="email"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </AuthPage>
    </AuthShell>
  );
});

/** Apply a language to the same mounted page to inspect its retained draft. */
export const EditableDraft = { render: () => <ShellWithDraft /> };

export const PendingSelection = {
  render: () => <ShellWithDraft />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const trigger = await waitFor(() => canvasElement.querySelector<HTMLButtonElement>('[role=combobox]'));
    const next = trigger.lang === 'ja' ? 'de' : 'ja';
    trigger.click();
    const option = await waitFor(() => document.querySelector<HTMLElement>(`[role=option][lang="${next}"]`));
    option.click();
    await waitFor(() => button(canvasElement, m.auth_locale_apply()));
    if (canvasElement.querySelector<HTMLInputElement>('#language-story-draft')?.value !== 'reader@example.test')
      throw new Error('A pending selection must preserve the mounted draft.');
  },
};
