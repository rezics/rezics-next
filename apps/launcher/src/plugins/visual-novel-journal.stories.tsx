import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';
import { journalsFor, libraryFor, nightTrain } from '../renderer/stories/library';
import { VisualNovelJournalPanel } from './visual-novel-journal';

function Journal({ conflict, refresh }: { conflict: boolean; refresh: () => void }) {
  const [api] = useState(() => journalsFor(libraryFor('returning'), conflict));
  return (
    <main className="content">
      <h1>{nightTrain.name}</h1>
      <VisualNovelJournalPanel api={api} instance={nightTrain} refresh={refresh} />
    </main>
  );
}

const meta = {
  title: 'Reading/Visual Novel Journal',
  component: Journal,
  args: { conflict: false, refresh: fn() },
  render: (args) => <Journal key={String(args.conflict)} {...args} />,
  parameters: {
    docs: {
      description: {
        component:
          'The same Night Train journal is available through the Visual novels collection. Enable conflict to simulate another edit just before the next save.',
      },
    },
  },
} satisfies Meta<typeof Journal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadingSecondRoute: Story = {};

export const SaveRoute: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Complete The signal keeper' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save journal' }));
    await expect(await canvas.findByText('Journal saved.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Save journal' })).toBeDisabled();
    await expect(args.refresh).toHaveBeenCalledOnce();
  },
};

export const ReloadAfterConflict: Story = {
  tags: ['!dev', 'interaction'],
  args: { conflict: true },
  play: async ({ canvas, userEvent, args }) => {
    const route = await canvas.findByRole('checkbox', { name: 'Complete The signal keeper' });
    await userEvent.click(route);
    await userEvent.click(canvas.getByRole('button', { name: 'Save journal' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('The journal changed.');
    await expect(route).toBeChecked();
    await expect(args.refresh).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Discard draft and reload' }));
    await expect(await canvas.findByText('Journal reloaded.')).toBeVisible();
    await expect(route).not.toBeChecked();
    await expect(canvas.getByRole('button', { name: 'Save journal' })).toBeDisabled();
  },
};
