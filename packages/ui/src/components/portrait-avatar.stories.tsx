import type { Meta, StoryObj } from '@storybook/react-vite';
import { Compass } from 'lucide-react';
import { expect, waitFor, within } from 'storybook/test';
import { brokenSrc, fixtureSrc } from '../stories/media-fixtures.ts';
import { PortraitAvatar } from './portrait-avatar.tsx';

const meta = {
  title: 'Media/Portrait Avatar',
  component: PortraitAvatar,
  tags: ['autodocs'],
  args: { name: 'Field Notes Circle', emoji: '📖', size: 'lg' },
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Show a named portrait with a labelled image. When the image is unavailable, the supplied icon or emoji keeps the same accessible name.',
      },
    },
  },
} satisfies Meta<typeof PortraitAvatar>;
export default meta;
type Story = StoryObj<typeof meta>;

const media = { media: 'field-notes', format: 'webp', width: 320 } as const;

export const Image: Story = {
  args: { src: fixtureSrc(media) },
  async play({ args, canvasElement }) {
    const portrait = within(canvasElement).getByRole('img', { name: args.name });
    await waitFor(() => expect(portrait.querySelector('[data-slot="avatar-image"]')).toBeVisible());
    expect(portrait.querySelector('[data-slot="avatar-fallback"]')).toBeNull();
  },
};

export const Fallbacks: Story = {
  render: (args) => (
    <div className="flex items-center gap-4">
      <PortraitAvatar {...args} src={brokenSrc(media)} />
      <PortraitAvatar
        name="Map Readers"
        emoji="🗺️"
        icon={<Compass aria-hidden="true" className="size-5" />}
        size="lg"
      />
    </div>
  ),
  async play({ args, canvasElement }) {
    const canvas = within(canvasElement);
    const emoji = canvas.getByRole('img', { name: args.name });
    await expect(await within(emoji).findByText(args.emoji)).toBeVisible();
    expect(emoji.querySelector('[data-slot="avatar-image"]')).toBeNull();
    const icon = canvas.getByRole('img', { name: 'Map Readers' });
    await waitFor(() => expect(icon.querySelector('[data-slot="avatar-fallback"] svg')).toBeVisible());
    expect(within(icon).queryByText('🗺️')).toBeNull();
  },
};
