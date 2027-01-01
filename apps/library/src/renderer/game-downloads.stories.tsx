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
