import type { Meta, StoryObj } from '@storybook/react-vite';
import { LauncherApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';

const meta = {
  title: 'Library/Mod profiles',
  component: LauncherApp,
  args: { development: false },
  tags: ['api-owner'],
  parameters: {
    docs: {
      description: {
        component:
          'Imported Windows Unity game. Simulated ZIPs include one missing dependency on the first pick. Add more ZIPs to complete the set. Import uses an independent collection with one missing file.',
      },
    },
  },
} satisfies Meta<typeof LauncherApp>;
export default meta;
type Story = StoryObj<typeof meta>;

const open: Story['play'] = async ({ canvas, userEvent }) => {
  const games = await canvas.findAllByText('Harbor Pilot', { exact: true });
  await userEvent.click(games.at(-1)!);
  await userEvent.click(await canvas.findByRole('tab', { name: 'Mod profiles' }));
};

export const Installed: Story = { beforeEach: withDesktop('mod-profiles'), play: open };
export const FirstProfile: Story = { beforeEach: withDesktop('returning'), play: open };
export const Interrupted: Story = { beforeEach: withDesktop('mod-recovery'), play: open };
