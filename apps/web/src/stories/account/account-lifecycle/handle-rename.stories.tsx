import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { exampleHandle } from '../../../kernel/fake/settings-account';
import { m } from '../../../paraglide/messages.js';
import { AccountExample } from '../security/account-example';

const meta = {
  title: 'Account/Account Lifecycle/Handle Rename',
  id: 'patterns-account-handle-rename',
  component: AccountExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof AccountExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CurrentSelf: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: m.settings_account_rename_continue() });
    await expect(link).toHaveAttribute('href', 'https://auth.example.test/account/rename');
    await expect(canvas.getByText(`@${exampleHandle}`)).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
    await expect(canvas.queryByText(m.settings_account_csrf_unavailable())).toBeNull();
    await expect(canvas.getByText(m.rwsafetymenu_confirm())).toBeVisible();
    await expect(canvas.getByText(m.rwsafetymenu_forward())).toBeVisible();
  },
};

export const Handleless: Story = {
  args: { scenario: 'handleless' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: m.settings_account_first_handle_continue() })).toHaveAttribute(
      'href',
      'https://auth.example.test/account/rename',
    );
    await expect(canvas.queryByText(m.rwsafetymenu_forward())).toBeNull();
  },
};
export const CapabilityUnavailable: Story = { args: { scenario: 'unavailable' } };
export const IssuerUnavailable: Story = { args: { scenario: 'missing-issuer' } };

export const RetryAndReview: Story = {
  args: { scenario: 'unavailable' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = canvas.getByRole('button', {
      name: `${m.settings_reload()}: ${m.settings_account_rename_heading()}`,
    });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    const link = await canvas.findByRole('link', { name: m.settings_account_rename_continue() });
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const page = within(canvasElement.ownerDocument.body);
    const review = await page.findByRole('dialog');
    await expect(review).toHaveTextContent('https://auth.example.test/account/rename');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(link).toHaveFocus());
  },
};
