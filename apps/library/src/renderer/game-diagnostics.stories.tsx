import type { Meta, StoryObj } from '@storybook/react-vite';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';

const meta = {
  title: 'Library/Game diagnostics',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

function settings(permitted: boolean) {
  return () => {
    let enabled = false;
    const reset = withDesktop('returning', () => ({
      async readRezicsDevice() {
        return {
          connected: true,
          account: { id: 'player', name: 'River', remembered: true, scopes: permitted ? ['launcher:report'] : [] },
        };
      },
      async setRezicsConnected() {},
      async readGameDiagnostics() {
        return { enabled, permitted, online: true };
      },
      async setGameDiagnostics(accountId, value) {
        if (accountId !== 'player' || !permitted) throw new Error('Check the active account.');
        enabled = value;
        return { enabled, permitted, online: true };
      },
    }))();
    window.localStorage.setItem('rezics.library.mode', 'device');
    return reset;
  };
}

type Story = StoryObj<typeof meta>;
const openSettings: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: /^(Settings|设置|設定)$/ }));
  const control = await canvas.findByRole('switch', { name: /Share diagnostics|共享此账号|分享此帳號/ });
  control.scrollIntoView({ block: 'center' });
};

export const PersonalChoice: Story = { beforeEach: settings(true), play: openSettings };
export const MissingPermission: Story = { beforeEach: settings(false), play: openSettings };
