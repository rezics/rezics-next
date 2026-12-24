import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { AccountExample as Example } from './account-example';
import { m } from '../../../paraglide/messages.js';
import { AccountSafetyCard } from '../../../settings/account-safety';

const meta = {
  title: 'Account/Security/Account Safety',
  id: 'patterns-account-account-safety',
  component: AccountSafetyCard,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof AccountSafetyCard>;
export default meta;
type Story = StoryObj<typeof Example>;

export const Default: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const security = canvas.getByRole('link', { name: m.account_security_settings() });
    const deletion = canvas.getByRole('link', { name: m.settings_account_delete_continue() });
    await expect(security).toHaveAttribute('href', 'https://auth.example.test/security');
    await expect(deletion).toHaveAttribute('href', 'https://auth.example.test/account/delete');
    await expect(canvas.getByRole('link', { name: m.settings_account_rename_continue() })).toHaveAttribute(
      'href',
      'https://auth.example.test/account/rename',
    );
  },
};

export const OpenDeletion: Story = {
  tags: ['!dev'],
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const deletion = within(canvasElement).getByRole('link', { name: m.settings_account_delete_continue() });
    // Keep the story in place while exercising the actual navigation entry.
    let activated = false;
    deletion.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        activated = true;
      },
      { once: true },
    );
    deletion.focus();
    await userEvent.keyboard('{Enter}');
    await expect(activated).toBe(true);
    await expect(deletion).toHaveFocus();
  },
};

export const MissingIssuer: Story = {
  render: () => <Example scenario="missing-issuer" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.settings_account_auth_unavailable());
    await expect(canvas.queryByRole('link')).toBeNull();
    await expect(canvas.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
  },
};

export const SignedOut: Story = {
  render: () => <Example scenario="signed-out" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      '/auth/sign-in?return_to=%2Fsettings%23account',
    );
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.settings_account_delete_continue() })).toBeNull();
  },
};

export const SignOutUnavailable: Story = { render: () => <Example scenario="missing-csrf" /> };

export const MissingCsrf: Story = {
  tags: ['interaction'],
  render: () => <Example scenario="missing-csrf" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: m.account_sign_out() })).toBeDisabled();
    await expect(canvas.getByRole('status')).toHaveTextContent(m.settings_account_csrf_unavailable());
    const reload = canvas.getByRole('button', { name: `${m.settings_reload()}: ${m.account_sign_out()}` });
    await expect(canvas.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
    reload.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('button', { name: m.account_sign_out() })).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.settings_account_rename_continue() })).toBeVisible();
    await expect(canvas.queryByRole('status')).toBeNull();
  },
};
