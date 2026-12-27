import { expect, waitFor, within } from 'storybook/test';
import type { Meta } from '@storybook/react-vite';
import { exampleAttachment } from './fixture';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Items/Attachments',
  component: VaultPreview,
  args: { scenario: 'localProfile', page: 'logins' },
} satisfies Meta<typeof VaultPreview>;

function choose(input: HTMLElement, name: string) {
  if (!(input instanceof HTMLInputElement)) throw Error('Expected a file picker.');
  const selection = new DataTransfer();
  selection.items.add(exampleAttachment(name));
  input.files = selection.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const original = 'Studio handover notes (December).txt';
const replacement = 'Studio handover notes (December) — revised for the afternoon team.txt';

export const ReplaceFile: Story = {
  name: 'Review a replacement before saving',
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'New item' }));
    const editor = within(await body.findByRole('dialog'));
    await userEvent.click(editor.getByRole('combobox', { name: 'Type' }));
    await userEvent.click(await body.findByRole('option', { name: 'Attachment' }));
    await userEvent.type(editor.getByLabelText('Title'), 'Studio handover');
    const save = editor.getByRole('button', { name: 'Save' });
    await expect(save).toBeDisabled();
    choose(editor.getByLabelText('Attach file'), original);
    await userEvent.click(await editor.findByRole('button', { name: 'Clear selection' }));
    await expect(save).toBeDisabled();
    choose(editor.getByLabelText('Attach file'), original);
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit' }));
    const edit = within(await body.findByRole('dialog'));
    choose(edit.getByLabelText('Replace file'), replacement);
    await userEvent.click(await edit.findByRole('button', { name: 'Undo replacement' }));
    await waitFor(() => expect(edit.queryByText(replacement)).toBeNull());
    await waitFor(() => expect(edit.getByText(original)).toBeVisible());
    choose(edit.getByLabelText('Replace file'), replacement);
    await waitFor(() => expect(edit.getByText(replacement)).toBeVisible());
  },
};

export const ExportFile: Story = {
  name: 'Review an unencrypted copy',
  play: async (context) => {
    await ReplaceFile.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(editor.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(canvas.getByText(replacement)).toBeVisible());
    const save = await canvas.findByRole('button', { name: 'Save decrypted file' });
    await expect(save).toHaveAccessibleDescription(/even when Vault is locked/);
  },
};
