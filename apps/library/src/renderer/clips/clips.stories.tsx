import { expect, userEvent, within } from 'storybook/test';
import { requestVideoWindow } from '../window-capture';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LocalClips } from './index';

/** The illustrative picker has no access to an actual window. */
async function harbor() {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, 390);
  sky.addColorStop(0, '#122043');
  sky.addColorStop(0.69, '#a36c98');
  sky.addColorStop(1, '#ffbd8d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 960, 540);
  ctx.beginPath();
  ctx.arc(686, 224, 64, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffe3a8';
  ctx.fill();
  for (let i = 0; i < 21; i++) {
    const top = 310 - Math.sin(i * 3.8) * 45;
    ctx.fillStyle = '#453659';
    ctx.fillRect(i * 49, top, 51, 142);
    ctx.fillStyle = '#f7ad8a';
    ctx.fillRect(i * 49 + 10, top + 12, 12, 5);
  }
  ctx.fillStyle = '#19264a';
  ctx.fillRect(0, 375, 960, 165);
  ctx.fillStyle = '#fff';
  ctx.font = '24px sans-serif';
  ctx.fillText('Harbor · Player 027', 32, 46);
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('Last ferry', 60, 225);
  const stream = canvas.captureStream(24);
  const start = performance.now();
  function draw() {
    if (!stream.active) return;
    ctx.fillStyle = '#19264a';
    ctx.fillRect(0, 440, 960, 90);
    ctx.fillStyle = '#ffcc99';
    ctx.fillRect(60, 452, Math.min(840, (performance.now() - start) * 0.04), 5);
    requestAnimationFrame(draw);
  }
  draw();
  return stream;
}
const meta = {
  title: 'Library/Installed Games/Local clips',
  component: LocalClips,
  args: {
    instance: {
      id: 'harbor',
      kind: 'local',
      name: 'Harbor',
      openSource: { version: '2.4', packageId: 'harbor', releaseId: 'winter-ferry' },
    },
    pick: harbor,
  },
  decorators: [
    (Story) => (
      <main className="mx-auto max-w-5xl p-4">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof LocalClips>;
export default meta;
export const WindowRecording: StoryObj<typeof meta> = {};

/** Use an isolated canvas as the existing remote preview. No peer or media permission is involved. */
export const RemotePreviewOpen: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const preview = await requestVideoWindow('remote', harbor);
    try {
      const page = within(canvasElement);
      await userEvent.click(
        await page.findByRole('button', { name: /Choose window to record|选择录制窗口|選取錄製視窗/u }),
      );
      await expect(await page.findByRole('alert')).toHaveTextContent(/Remote play|远程游玩|遠端遊玩/u);
      await expect(preview.active).toBe(true);
    } finally {
      preview.getTracks().forEach((track) => track.stop());
    }
  },
};
