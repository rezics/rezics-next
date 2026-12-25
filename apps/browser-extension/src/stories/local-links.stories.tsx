import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { LocalLinkForm } from '../../../browser/src/workspace/LocalEditor';
import css from '../../../browser/src/workspace/style.css?inline';

function LocalLink({ folder, concurrent = false }: { folder: boolean; concurrent?: boolean }) {
  const [open, edit] = useState(true);
  const [link, setLink] = useState({ name: 'Field notes', target: folder ? 'Spring' : 'spring.txt' });
  return (
    <main className="viewer">
      <style>{css}</style>
      <h1>{link.target}</h1>
      <p>
        Saved as <bdi>{link.name}</bdi>
      </p>
      <Button variant="outline" onClick={() => edit(true)}>
        Edit saved link
      </Button>
      {open && (
        <LocalLinkForm
          item={{ name: link.name, kind: folder ? 'directory' : 'file' }}
          currentName={link.name}
          close={() => edit(false)}
          select={async () => {
            if (concurrent) setLink({ ...link, name: 'Shared notes' });
            return { name: folder ? 'Summer' : 'summer.txt' };
          }}
          save={async (name, selected) => setLink({ name, target: selected?.name ?? link.target })}
        />
      )}
    </main>
  );
}

export default {
  title: 'Workspace/Local links',
  component: LocalLink,
  parameters: {
    docs: {
      description: {
        component:
          'Replace a missing file or folder link. The simulated picker offers a new name and keeps all changes in this preview.',
      },
    },
  },
} satisfies Meta<typeof LocalLink>;
type Story = StoryObj<typeof LocalLink>;
export const MovedFile: Story = {
  args: { folder: false },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const editor = within(await body.findByRole('dialog'));
    await userEvent.click(editor.getByRole('button', { name: 'Choose file' }));
    await editor.findByText('summer.txt');
    await expect(editor.getByLabelText('Display name')).toHaveValue('Field notes');
    await expect(editor.getByRole('button', { name: 'Replace link' })).toBeEnabled();
  },
};
export const MovedFolder: Story = {
  args: { folder: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(editor.getByRole('button', { name: 'Choose folder' }));
    await userEvent.click(await editor.findByRole('button', { name: 'Replace link' }));
    await canvas.findByRole('heading', { name: 'Summer' });
    await expect(canvas.getByText('Field notes')).toBeVisible();
  },
};

export const RenamedDuringSelection: Story = {
  args: { folder: false, concurrent: true },
  play: async ({ canvasElement, userEvent }) => {
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(editor.getByRole('button', { name: 'Choose file' }));
    await editor.findByRole('button', { name: 'Use updated name' });
    await expect(editor.getByRole('button', { name: 'Replace link' })).toBeDisabled();
    await expect(editor.getByLabelText('Display name')).toHaveValue('Field notes');
    await expect(editor.getByText('summer.txt')).toBeVisible();
  },
};
