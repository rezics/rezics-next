import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { DeviceState } from '../shared/rezics-device';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';

const meta = {
  title: 'Library/Game diagnostics',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

function settings(scopes: string[]) {
  const permitted = scopes.includes('launcher:observe');
  return () => {
    let enabled = false;
    const reset = withDesktop('returning', () => ({
      async readRezicsDevice() {
        return {
          connected: true,
          account: { id: 'player', name: 'River', remembered: true, scopes },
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
const openSettings: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: /^(Settings|设置|設定)$/ }));
  const control = await canvas.findByRole('switch', { name: /Share diagnostics|共享此账号|分享此帳號/ });
  control.closest('section')?.scrollIntoView({ block: 'center' });
};

export const PersonalChoice: Story = { beforeEach: settings(['launcher:observe']), play: openSettings };
export const MissingPermission: Story = { beforeEach: settings([]), play: openSettings };

export const ExtensionReportsOnly: Story = {
  beforeEach: settings(['launcher:report']),
  play: async (context) => {
    await openSettings(context);
    const control = context.canvas.getByRole('switch', { name: /Share diagnostics|共享此账号|分享此帳號/ });
    await context.canvas.findByText(/Nothing is sent|当前不会发送数据|目前不會傳送資料/);
    await expect(control).toHaveAttribute('aria-disabled', 'true');
    await expect(control).toHaveAttribute('aria-checked', 'false');
  },
};

async function openSignIn({ canvas, userEvent }: Parameters<NonNullable<Story['play']>>[0]) {
  await userEvent.click(await canvas.findByRole('button', { name: /Sign in to REZICS|登录 REZICS|登入 REZICS/ }));
  return within(await within(document.body).findByRole('dialog'));
}

export const DevicePermission: Story = {
  beforeEach: withDesktop('returning', () => ({
    async readRezicsDevice() {
      return { connected: false };
    },
    async setRezicsConnected() {},
  })),
  play: async (context) => {
    const { userEvent } = context;
    const dialog = await openSignIn(context);
    await userEvent.click(await dialog.findByText(/Collections, saves and more|收藏、存档等|收藏、存檔等/));
    const extension = await dialog.findByRole('checkbox', {
      name: /Report extension releases|举报扩展版本|檢舉擴充功能版本/,
    });
    const observation = await dialog.findByRole('checkbox', {
      name: /Allow game diagnostics|游戏诊断数据|遊戲診斷資料/,
    });
    observation.scrollIntoView({ block: 'center' });
    await expect(observation).not.toBeChecked();
    await userEvent.click(extension);
    await expect(observation).not.toBeChecked();
  },
};

export const Approval: Story = {
  beforeEach: withDesktop('returning', () => {
    const listeners = new Set<() => void>();
    let state: DeviceState = { connected: false };
    let stop: (() => void) | undefined;
    return {
      async readRezicsDevice() {
        return state;
      },
      async setRezicsConnected() {},
      onRezicsDeviceChanged(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      async signInRezicsDevice() {
        state = {
          connected: false,
          offer: { userCode: 'TEST-1234', verificationUri: 'https://example.invalid/device' },
        };
        for (const notify of listeners) notify();
        await new Promise<void>((resolve) => {
          stop = resolve;
        });
      },
      async cancelRezicsSignIn() {
        stop?.();
      },
      async openRezicsVerification() {
        throw new Error('Could not open the browser. Open the displayed address manually.');
      },
    };
  }),
  play: async (context) => {
    const dialog = await openSignIn(context);
    await context.userEvent.click(
      await dialog.findByRole('button', { name: /Request sign-in code|获取登录码|取得登入碼/ }),
    );
    await dialog.findByText('TEST-1234');
  },
};

export const LockedStorage: Story = {
  beforeEach: withDesktop('returning', () => ({
    async readRezicsDevice() {
      return {
        connected: false,
        blocked: true as const,
        warning: 'Cannot open the saved device. Unlock protected storage or forget the saved sign-in.',
      };
    },
    async setRezicsConnected() {},
  })),
  play: async (context) => {
    const dialog = await openSignIn(context);
    await dialog.findByRole('button', { name: /Forget saved sign-in|清除已保存的登录信息|清除已儲存的登入資訊/ });
  },
};

export const ManageDevice: Story = {
  beforeEach: settings(['library_entry:list', 'progress_session:read', 'launcher:report', 'launcher:observe']),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Manage device|管理设备|管理裝置/ }));
    const dialog = within(await within(document.body).findByRole('dialog'));
    await dialog.findByText(/List Library entries|列出游戏库条目|列出遊戲庫條目/);
    await dialog.findByText(/Read progress sessions|读取进度记录|讀取進度記錄/);
  },
};
