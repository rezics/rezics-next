import { defaultTransfers } from '../../shared/task-hub';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LibraryApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

const meta = {
  title: 'Library/Mod profiles',
  component: LibraryApp,
  args: { development: false },
  parameters: {
    docs: {
      description: {
        component:
          'Imported Windows Unity game. Simulated ZIPs include one missing dependency on the first pick. Add more ZIPs to complete the set. Import uses an independent collection with one missing file.',
      },
    },
  },
} satisfies Meta<typeof LibraryApp>;
export default meta;
type Story = StoryObj<typeof meta>;

const open: Story['play'] = async ({ canvas, userEvent }) => {
  const games = await canvas.findAllByText('Harbor Pilot', { exact: true });
  await userEvent.click(games.at(-1)!);
  await userEvent.click(await canvas.findByRole('tab', { name: 'Mod profiles' }));
};

export const Installed: Story = { beforeEach: withDesktop('mod-profiles'), play: open };
export const SavedBeforeSwitching: Story = {
  beforeEach: withDesktop('mod-profiles'),
  play: async (context) => {
    await open(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'Import .r2z' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Collect packages' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Choose file for/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Review profile' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save profile' }));
    await canvas.findByRole('button', { name: 'Check files' });
  },
};
export const ResumeFromTasks: Story = {
  beforeEach: withDesktop('mod-profiles', () => ({
    readTasks: async () => ({
      revision: 1,
      transfers: defaultTransfers,
      gameDownloadsRevision: 0,
      persistent: true,
      tasks: [
        { id: 'verify', kind: 'mod-verify', instanceId: 'game-harbor', state: 'cancelled', updatedAt: 1778217120000 },
      ],
    }),
  })),
  play: async (context) => {
    await open(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'Import .r2z' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Read file' }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: /ChartTable.cfg/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Collect packages' }));
    await canvas.findByRole('button', { name: /Choose file for/ });
    await userEvent.click(await canvas.findByRole('button', { name: 'Task Hub' }));
  },
};
export const FirstProfile: Story = { beforeEach: withDesktop('returning'), play: open };
export const Interrupted: Story = { beforeEach: withDesktop('mod-recovery'), play: open };
