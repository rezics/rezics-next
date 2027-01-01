import { navigateController } from '@rezics/ui/hooks/controller-navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';
import { installedVoyage } from './stories/game-versions';
import { interruptedGames, voyage, voyageReview } from './stories/game-downloads';

const meta = {
  title: 'Library/Game downloads',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

export const QueuedGames: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', () => interruptedGames(true)),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub|任务中心|工作中心/ }));
    await expect(
      await canvas.findByRole('button', { name: /(Download next|优先下载|優先下載).*Night Train/ }),
    ).toBeVisible();
  },
};

export const ControllerQueue: StoryObj<typeof meta> = {
  tags: ['interaction'],
  beforeEach: withDesktop('returning', () => interruptedGames(true)),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub|任务中心|工作中心/ }));
    await userEvent.click(await canvas.findByText(/Game download settings|游戏下载设置|遊戲下載設定/));
    const { controller } = await window.library.overlayPreferences();
    const options = { primary: controller?.primary ?? 'south', back: () => {} } as const;
    const parallel = canvas.getByRole('spinbutton', { name: /Concurrent games|并行下载数|同時下載數/ });
    parallel.focus();
    navigateController('right', options);
    await expect(parallel).toHaveValue(2);
    const save = canvas.getByRole('button', { name: /Save settings|保存设置|儲存設定/ });
    await userEvent.click(save);
    await canvas.findByText(/Settings applied|已应用设置|已套用設定/);
    await expect(save).toHaveFocus();
    navigateController('down', options);
    await expect(canvas.getByRole('button', { name: /(Pause download|暂停下载|暫停下載).*Voyage/ })).toHaveFocus();
  },
};

export const PausedGames: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', interruptedGames),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub|任务中心|工作中心/ }));
    await expect(
      await canvas.findByRole('button', { name: /(Resume|继续下载|繼續下載) Voyage.*voyage-may/ }),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: /(Resume|继续下载|繼續下載) Voyage.*voyage-june/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /(Resume repair|继续修复|繼續修復).*voyage-april/ })).toBeVisible();
  },
};

export const Storage: StoryObj<typeof meta> = {
  beforeEach: () => {
    const cleanup = withDesktop('returning', installedVoyage)();
    window.localStorage.setItem('rezics.library.mode', 'web');
    return cleanup;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Voyage to the Outer Islands'));
    await userEvent.click(await canvas.findByRole('button', { name: /^Storage$|^存储空间$|^儲存空間$/ }));
  },
};
export const InstalledVersions: StoryObj<typeof meta> = {
  beforeEach: () => {
    const cleanup = withDesktop('returning', installedVoyage)();
    window.localStorage.setItem('rezics.library.mode', 'web');
    return cleanup;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Voyage to the Outer Islands'));
    await userEvent.click(
      await canvas.findByRole('button', { name: /View release in catalogue|在目录中查看版本|在目錄中檢視版本/ }),
    );
    await expect(await canvas.findByText('Fixes dock arrivals after midnight.')).toBeVisible();
  },
};

export const ExternalGame: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', installedVoyage),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByText('Harbor Pilot')).at(-1)!);
    await userEvent.click(await canvas.findByRole('button', { name: /^Storage$|^存储空间$|^儲存空間$/ }));
  },
};

export const LimitedSpace: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', () => {
    const entry = {
      ...voyage,
      title:
        'Voyage to the Outer Islands · 远海航行特别版 · 海風群島遠征隊 · IslandExpeditionAcrossTheNorthernPassageCollectorsEdition',
    };
    let attempts = 0;
    return {
      ...interruptedGames(),
      async listOpenSourceDownloads() {
        return { items: [entry], nextCursor: null };
      },
      async reviewOpenSourceRelease() {
        const review = voyageReview(entry.bytes, entry);
        if (!attempts++)
          review.space = { status: 'insufficient', requiredBytes: '31138512896', availableBytes: '10995116277' };
        return review;
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub|任务中心|工作中心/ }));
    await expect(
      await canvas.findByRole('button', { name: /(Resume|继续下载|繼續下載) Voyage.*voyage-may/ }),
    ).toBeVisible();
  },
};

export const ReconnectGameDrive: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', () => {
    let attempts = 0;
    return {
      ...interruptedGames(),
      async reviewOpenSourceRelease() {
        const review = voyageReview(voyage.bytes);
        review.local = 'uninstalled';
        review.restoreDirectory = 'E:/Games/REZICS Games/game-1b235c2b-a4b9-4094-81aa-7c4481ab6d37';
        if (attempts++ === 0) review.space = { status: 'disconnected' };
        else
          review.space = {
            status: attempts === 2 ? 'insufficient' : 'ready',
            requiredBytes: String(29 * 1024 ** 3),
            availableBytes: String(78 * 1024 ** 3),
            destination: {
              requiredBytes: String(36 * 1024 ** 3),
              availableBytes: String((attempts === 2 ? 8 : 48) * 1024 ** 3),
            },
          };
        return review;
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Task Hub|任务中心|工作中心/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /(Resume|继续下载|繼續下載) Voyage.*voyage-may/ }));
  },
};

function verification(issue: Parameters<typeof installedVoyage>[0]): StoryObj<typeof meta> {
  return {
    beforeEach: withDesktop('returning', () => installedVoyage(issue)),
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(await canvas.findByText('Voyage to the Outer Islands'));
      await userEvent.click(await canvas.findByRole('button', { name: /Verify game files|验证游戏文件|驗證遊戲檔案/ }));
    },
  };
}
export const VerifyChangedFiles = verification('changed');
export const VerifyMissingIndex = verification('index');
export const VerifyInProgress = verification('running');
export const VerifyBlockedFile = verification('blocked');
