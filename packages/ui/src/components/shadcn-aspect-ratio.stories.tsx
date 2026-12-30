import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyImage } from '../../../../scripts/storybook/media.ts';
import { expect, within } from 'storybook/test';
import { AspectRatio } from '@rezics/ui/shadcn/aspect-ratio';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Aspect Ratio',
  component: AspectRatio,
  tags: ['autodocs'],
  decorators: [withSurface],
  args: { ratio: 2 / 3 },
} satisfies Meta<typeof AspectRatio>;
export default meta;
type Story = StoryObj<typeof meta>;

const ratioOf = (element: HTMLElement) =>
  element.getBoundingClientRect().width / element.getBoundingClientRect().height;

export const Cover: Story = {
  render: (args, { globals }) => {
    const image = storyImage('wave', globals.media);
    return (
      <div className="w-40">
        <AspectRatio {...args} className="overflow-hidden rounded-xl bg-muted">
          <img src={image.src} alt={image.alt} className="size-full object-cover" />
        </AspectRatio>
      </div>
    );
  },
  async play({ canvasElement, globals }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img', { name: storyImage('wave', globals.media).alt })).toBeVisible();
    const box = canvasElement.querySelector<HTMLElement>('[data-slot="aspect-ratio"]')!;
    await expect(ratioOf(box)).toBeCloseTo(2 / 3, 2);
  },
};

export const Widescreen: Story = {
  args: { ratio: 16 / 9 },
  render: (args) => (
    <div className="w-80">
      <AspectRatio {...args} className="grid place-items-center rounded-xl bg-muted text-sm text-muted-foreground">
        <span>Trailer unavailable</span>
      </AspectRatio>
    </div>
  ),
  async play({ canvasElement }) {
    await expect(within(canvasElement).getByText('Trailer unavailable')).toBeVisible();
    const box = canvasElement.querySelector<HTMLElement>('[data-slot="aspect-ratio"]')!;
    await expect(ratioOf(box)).toBeCloseTo(16 / 9, 2);
  },
};

export const MissingImageWithCjkText: Story = {
  render: (args) => (
    <div className="w-40">
      <AspectRatio
        {...args}
        className="grid place-items-center overflow-hidden rounded-xl bg-muted p-2 text-center text-sm"
      >
        <span>封面尚未提供：三體 II 黑暗森林（日本語版）</span>
      </AspectRatio>
    </div>
  ),
  async play({ canvasElement }) {
    await expect(within(canvasElement).getByText(/封面尚未提供/)).toBeVisible();
  },
};
