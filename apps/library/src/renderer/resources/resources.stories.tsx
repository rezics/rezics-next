import type { BindingLocation, LibraryRef } from '@rezics/library-contract';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, within } from 'storybook/test';
import { ResourceLibrary } from './index';
import { locationText } from './link';
import { initial, resourceFixture, type Scenario } from './resources.fixture';

function Visit({ scenario }: { scenario: Scenario }) {
  const [api] = useState(() => resourceFixture(scenario));
  const [selected, onSelect] = useState<LibraryRef | null>(initial[scenario] ?? null);
  const [inspected, onInspect] = useState<BindingLocation>();
  return (
    <main className="content">
      <LoadingFeedbackProvider label="Loading resources">
        {inspected ? (
          <div className="stack">
            <h1>Launcher</h1>
            <p>{locationText(inspected)}</p>
            <Button onClick={() => onInspect(undefined)}>Back to Library</Button>
          </div>
        ) : (
          <ResourceLibrary
            api={api}
            accountId={scenario === 'offline' ? null : 'studio'}
            selected={selected}
            onSelect={onSelect}
            onInspect={onInspect}
          />
        )}
      </LoadingFeedbackProvider>
    </main>
  );
}

const meta = {
  title: 'Library/Resources',
  component: Visit,
  parameters: {
    docs: {
      description: {
        component:
          'The desktop Library page with an in-memory profile. File and folder choices, online access, Launcher handoffs and opening destinations are simulated. No local files are read or opened.',
      },
    },
  },
} satisfies Meta<typeof Visit>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Studio: Story = { args: { scenario: 'studio' } };
export const ChooseWorktree: Story = { args: { scenario: 'component' } };
export const RepairFile: Story = { args: { scenario: 'repair' } };
export const CustomWorld: Story = { args: { scenario: 'world' } };
export const PrivateFirstVisit: Story = { args: { scenario: 'offline' } };
export const TeamAccessEnded: Story = { args: { scenario: 'withdrawn' } };
export const PinnedRevisionChanged: Story = { args: { scenario: 'changed' } };
export const ManualTeamAccess: Story = { args: { scenario: 'manual' } };
export const LargerLibrary: Story = { args: { scenario: 'pages' } };

export const ReturnToLastPage: Story = {
  args: { scenario: 'pages' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Winter garden/ }));
    await canvas.findByRole('heading', { name: 'Winter garden' });
    await userEvent.click(canvas.getByRole('button', { name: 'Back' }));
    await expect(await canvas.findByRole('button', { name: /Winter garden/ })).toHaveFocus();
  },
};

export const ReviewSecondWorld: Story = {
  args: { scenario: 'world' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose Minecraft world' }));
    await userEvent.click((await screen.findAllByRole('button', { name: 'View worlds' }))[0]!);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[1]!);
    await screen.findByText(/Valley build · East marina/);
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'View in Launcher' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to Library' }));
    await expect(await canvas.findByText('East marina · valley')).toBeVisible();
  },
};

export const OwnedTeamOnNextPage: Story = {
  args: { scenario: 'studio' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Library source' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Team' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Browse my teams' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    await screen.findByText('@studio');
    await userEvent.click(screen.getByRole('button', { name: 'Choose Studio collective' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show team library' }));
    await expect(await canvas.findByRole('button', { name: /Design systems/ })).toBeVisible();
    await expect(canvas.getByText('@studio')).toBeVisible();
  },
};
