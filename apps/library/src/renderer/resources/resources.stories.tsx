import type { BindingLocation, LibraryRef } from '@rezics/library-contract';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, within } from 'storybook/test';
import { readProfile, resourceKey, withMembership } from '../workspace-model';
import { useResourceVisit } from './index';
import { locationText } from './link';
import { SearchField } from './shared';
import { initial, resourceFixture, teamProject, type Scenario } from './resources.fixture';

function Visit(props: { scenario: Scenario }) {
  return (
    <LoadingFeedbackProvider label="Loading resources">
      <ResourceCanvas {...props} />
    </LoadingFeedbackProvider>
  );
}

function ResourceCanvas({ scenario }: { scenario: Scenario }) {
  const [version, setVersion] = useState(0);
  const [api] = useState(() => resourceFixture(scenario, () => setVersion((value) => value + 1)));
  const [selected, onSelect] = useState<LibraryRef | null>(initial[scenario] ?? null);
  const [inspected, onInspect] = useState<BindingLocation>();
  const [query, change] = useState('');
  const [workspace] = useState(() => {
    const profile = readProfile(null);
    if (scenario !== 'work') return profile.all[0]!;
    const work = profile.all.find((space) => space.id === 'work')!;
    return withMembership(work, [resourceKey(teamProject, 'studio')], true);
  });
  const shelf = useResourceVisit({
    api,
    accountId: scenario === 'offline' ? null : 'studio',
    version,
    active: !inspected,
    query,
    workspace,
    selected,
    onSelect,
    onSaved: () => {},
    onInspect,
  });
  return (
    <main className="content">
      {inspected ? (
        <div className="stack">
          <h1>Review selection</h1>
          <p>{locationText(inspected)}</p>
          <Button onClick={() => onInspect(undefined)}>Back to Library</Button>
        </div>
      ) : (
        (shelf.detail ?? (
          <div className="mx-auto grid max-w-xl gap-4">
            <div className="actions">
              {shelf.findBy}
              <Button onClick={shelf.create}>New resource</Button>
            </div>
            <SearchField id="library-search" label="Search library" value={query} onChange={change} />
            {shelf.controls}
            {shelf.offer}
            <div className="actions">
              {shelf.rows.map(({ ref, item }) => {
                const id = [ref.scope, ref.resourceId, ref.targetId].join('/');
                const target = item.targets.find((choice) => choice.id === ref.targetId);
                return (
                  <Button id={id} key={id} variant="outline" onClick={(event) => shelf.open(ref, event.currentTarget)}>
                    {item.name}
                    {target && ' · ' + target.name}
                  </Button>
                );
              })}
            </div>
            {shelf.pages}
          </div>
        ))
      )}
      {shelf.dialogs}
    </main>
  );
}

const meta = {
  title: 'Library/Resource actions',
  component: Visit,
  parameters: {
    docs: {
      description: {
        component:
          'Isolated controls and details used by the Library shelf. All locations, team choices and installation reviews are simulated.',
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

export const FilteredDevicePage: Story = { args: { scenario: 'work' } };

export const ContinuePastExcludedGames: Story = {
  args: { scenario: 'work' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Personal library unavailable.');
    await canvas.findByRole('button', { name: 'Design systems' });
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }));
    await expect(await canvas.findByRole('button', { name: 'REZICS Next' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Design systems' })).toBeVisible();
  },
};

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
    await userEvent.click(await canvas.findByRole('button', { name: 'View world' }));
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
