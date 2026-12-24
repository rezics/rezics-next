import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { exampleHandle } from '../../../kernel/fake/settings-account';
import { AccountExample } from './account-example';

const meta = {
  title: 'Account/Security/Account Safety Recovery',
  id: 'patterns-account-account-safety-recovery',
  component: AccountExample,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof AccountExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function waiting({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await expect(canvas.getByText(m.settings_account_rename_failed())).toBeVisible();
  await expect(canvas.getByText(m.settings_retry_wait())).toBeVisible();
  await expect(canvas.queryByText(m.rwsafetymenu_confirm())).toBeNull();
  await expect(canvas.queryByText(m.rwsafetymenu_forward())).toBeNull();
  await expect(canvas.getByRole('link', { name: m.account_security_settings() })).toBeVisible();
  await expect(canvas.getByRole('button', { name: m.account_sign_out() })).toBeEnabled();
  await expect(
    canvas.getByRole('button', {
      name: `${m.settings_reload()}: ${m.settings_account_rename_heading()}`,
    }),
  ).toBeDisabled();
  await expect(canvas.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
}

export const RateLimited: Story = {
  args: { scenario: 'rate-limit' },
  play: waiting,
};

export const ServiceWait: Story = {
  args: { scenario: 'service-wait' },
  play: waiting,
};

export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.settings_account_rename_denied())).toBeVisible();
    await expect(
      canvas.getByRole('button', {
        name: `${m.settings_reload()}: ${m.settings_account_rename_heading()}`,
      }),
    ).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
  },
};

export const DeploymentUnavailable: Story = {
  args: { scenario: 'deployment' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.settings_account_rename_unavailable())).toBeVisible();
    await expect(canvas.getByText(`@${exampleHandle}`)).toBeVisible();
    await expect(canvas.queryByText(m.rwsafetymenu_forward())).toBeNull();
    await expect(canvas.queryByText(m.rwsafetymenu_confirm())).toBeNull();
    const reload = canvas.getByRole('button', {
      name: `${m.settings_reload()}: ${m.settings_account_rename_heading()}`,
    });
    await expect(reload).toBeEnabled();
    await expect(reload).toHaveAccessibleDescription(m.settings_account_rename_unavailable());
    await expect(canvas.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.account_security_settings() })).toBeVisible();
  },
};

/** The retired context is absent while a fresh owner prepares its original read. */
export const SessionRecovery: Story = {
  args: { scenario: 'loading' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(`@${exampleHandle}`)).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.settings_account_rename_continue() })).toBeNull();
    await expect(
      canvas.getByRole('button', { name: `${m.settings_reload()}: ${m.settings_account_rename_heading()}` }),
    ).toBeDisabled();
    await expect(canvas.getByRole('link', { name: m.account_security_settings() })).toBeVisible();
  },
};
