import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';

const meta = {
  title: 'Catalogue/Files and Evidence/Texture joins',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

// A pond background with an unfinished left edge. The four corners have distinct decoded colours.
async function pond() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const water = ctx.createLinearGradient(0, 0, 0, 512);
  water.addColorStop(0, '#167c87');
  water.addColorStop(1, '#133f65');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y <= 544; y += 32) {
    for (let x = (y % 64) - 64; x <= 544; x += 64) {
      ctx.beginPath();
      ctx.arc(x, y, 45, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#83f3e779';
      for (const radius of [45, 40, 35, 30, 25, 20]) {
        ctx.beginPath();
        ctx.arc(x, y, radius, Math.PI, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }
  for (const [x, y, angle] of [
    [89, 85, 0.65],
    [260, 256, -0.8],
    [420, 421, 3.6],
  ] as const) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = '#06293999';
    ctx.fill(new Path2D('M-47 9 Q4 -28 48 7 Q32 35 -47 9'));
    ctx.fillStyle = '#ff9b43';
    ctx.fill(new Path2D('M-26 0 Q-57 2 -59 -25 Q-44 -20 -36 -4 Q-52 -4 -66 11 Q-53 19 -26 0'));
    ctx.fill(new Path2D('M16 0 Q-2 -27 -17 -23 L0 0 L-17 23 Q-2 27 16 0'));
    ctx.fillStyle = '#fff3cc';
    ctx.fill(new Path2D('M-40 0 C-15 -11 22 -27 43 -4 Q48 0 43 4 C22 27 -15 11 -40 0'));
    ctx.fillStyle = '#ed6133';
    ctx.fill(new Path2D('M-27 -5 Q-13 -2 -22 7 L-5 12 Q-11 2 1 -13 Z M14 -15 Q28 0 14 15 Q29 15 36 9 Q25 3 33 -11 Z'));
    ctx.fillStyle = '#132d41';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(36, side * 5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.clearRect(0, 0, 6, 512);
  ctx.fillStyle = '#ffcc33';
  ctx.fillRect(511, 0, 1, 512);
  ctx.fillStyle = '#000';
  ctx.fillRect(511, 511, 1, 1);
  ctx.fillStyle = '#00ffff80';
  ctx.fillRect(0, 511, 1, 1);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not draw the pond texture');
  return new File([png], 'pond.png', { type: 'image/png' });
}

export const Pond: StoryObj<typeof meta> = {
  name: 'Cross a transparent edge at 1:1',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=image" />,
  play: async ({ canvas }) => {
    const file = await canvas.findByLabelText(m.asset_tool_file(), {}, { timeout: 15_000 });
    await userEvent.upload(file, await pond());
    await canvas.findByText('512 × 512 px', {}, { timeout: 15_000 });
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.asset_media_view() }), m.asset_media_tiles());
    await userEvent.click(canvas.getByRole('button', { name: m.asset_media_joins() }));
    const inspector = canvas.getByRole('group', { name: m.asset_media_inspect() });
    await expect(inspector).toHaveFocus();
    await expect(canvas.getByText('100%')).toBeVisible();
    await userEvent.keyboard('{ArrowLeft}');
    await canvas.findByText('(511, 0) RGBA 255 204 51 255');
    await userEvent.keyboard('{ArrowUp}');
    await canvas.findByText('(511, 511) RGBA 0 0 0 255');
    await userEvent.keyboard('{ArrowRight}');
    await canvas.findByText('(0, 511) RGBA 0 255 255 128');
    await userEvent.keyboard('{ArrowDown}');
    await canvas.findByText('(0, 0) RGBA 0 0 0 0');
    inspector.scrollIntoView({ block: 'center' });
  },
};
