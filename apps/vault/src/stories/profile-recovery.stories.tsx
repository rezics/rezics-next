import type { Meta } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { text } from '../messages';
import { sampleRecovery } from './fixture';
import { VaultPreview, type Story } from './preview';

export default { title: 'Access/Profile recovery', id: 'onboarding', component: VaultPreview } satisfies Meta<
  typeof VaultPreview
>;

export const CheckSavedRecoveryCode: Story = {
  name: 'Wrong final characters',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    for (const name of [text.newPassword, text.confirmPassword])
      await userEvent.type(await canvas.findByLabelText(name), 'sample for preview');
    await userEvent.click(canvas.getByRole('button', { name: text.create }));
    await userEvent.click(await canvas.findByRole('button', { name: text.kept }));
    await userEvent.type(await canvas.findByLabelText(text.lastFour), 'oops');
    await userEvent.click(canvas.getByRole('button', { name: text.confirmRecovery }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(text.codeMismatch);
    await expect(canvas.getByLabelText(text.lastFour)).toHaveFocus();
  },
};

export const InterruptedSetup: Story = {
  name: 'Sync interrupted after confirmation',
  args: { scenario: 'staged' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.deviceLock }));
    await userEvent.click(await canvas.findByRole('button', { name: text.kept }));
    const field = await canvas.findByLabelText(text.lastFour);
    await userEvent.type(field, 'oops');
    await userEvent.click(canvas.getByRole('button', { name: text.confirmRecovery }));
    await canvas.findByRole('alert');
    await expect(canvas.queryByRole('button', { name: text.localCopy })).not.toBeInTheDocument();
    await userEvent.keyboard(sampleRecovery.slice(-4));
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('button', { name: text.localCopy });
  },
};

export const RecoverWithOriginalAccount: Story = {
  name: 'Original account',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.recoverSynced }));
  },
};

const openRecovery: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: text.useRecovery }));
};

export const RecoverAfterApproval: Story = {
  name: 'Approved device',
  args: { scenario: 'approved' },
  play: openRecovery,
};
export const RecoverLockedProfile: Story = { name: 'Locked profile', args: { scenario: 'locked' }, play: openRecovery };
function chooseBackup(input: HTMLElement, name: string) {
  if (!(input instanceof HTMLInputElement)) throw Error('Expected a backup file input.');
  const files = new DataTransfer();
  files.items.add(new File([], name));
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export const IncompleteBackup: Story = {
  name: 'Incomplete download',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.import }));
    chooseBackup(await canvas.findByLabelText(text.backup), 'storybook-partial.json');
    await expect(await canvas.findByText(/backup looks incomplete/)).toBeVisible();
    await expect(canvas.queryByLabelText(text.password)).toBeNull();
  },
};

export const RecoverFromBackup: Story = {
  name: 'Import a backup',
  args: { scenario: 'new' },
  play: async (context) => {
    await IncompleteBackup.play!(context);
    const { canvas, userEvent } = context;
    chooseBackup(await canvas.findByLabelText(text.backup), 'storybook-sample.json');
    await userEvent.click(await canvas.findByRole('checkbox', { name: text.useRecovery }));
    await expect(await canvas.findByLabelText(text.recovery)).toBeVisible();
  },
};
