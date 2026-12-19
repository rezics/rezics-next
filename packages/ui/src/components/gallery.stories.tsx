import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support';
import { Gallery, type GalleryEntry, type GalleryMessages } from './gallery';
import { MediaImage } from './media-image';

const messages = {
  label: 'Gallery',
  choose: 'Choose media',
  previous: 'Previous media',
  next: 'Next media',
  empty: 'No media to show.',
  loadVideo: 'Load YouTube player',
  closeVideo: 'Close player',
  loadingVideo: 'Loading the video player…',
  videoUnavailable: 'The video cannot be played here.',
  retry: 'Retry player',
  watchOnYouTube: 'Watch on YouTube',
  watchOnSource: (host) => `Watch on ${host}`,
} satisfies GalleryMessages;

const screenshot = {
  id: 'observatory',
  kind: 'image',
  purpose: 'screenshot',
  title: 'The observatory at dusk',
} as const;
const trailer = {
  id: 'trailer',
  kind: 'video',
  purpose: 'trailer',
  title: 'Sample video',
  source: { provider: 'youtube', id: 'M7lc1UVf-VE' },
  credit: 'Google for Developers',
} satisfies GalleryEntry;
const observatory = new URL('../stories/gallery-observatory.webp', import.meta.url).href;

const meta = {
  title: 'Media/Gallery',
  component: Gallery,
  decorators: [withSurface],
  args: {
    messages,
    entries: [screenshot, trailer],
    renderImage: (entry) => (
      <MediaImage
        media={entry.id}
        width={960}
        height={600}
        variants={[{ format: 'webp', width: 960 }]}
        src={() => observatory}
        alt={entry.title}
        sizes="(min-width: 768px) 65vw, 100vw"
        className="w-full rounded-lg"
      />
    ),
  },
} satisfies Meta<typeof Gallery>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ImageAndTrailer: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const next = canvas.getByRole('button', { name: messages.next });
    await expect(canvas.getByRole('img', { name: screenshot.title })).toBeVisible();
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(next).toHaveFocus();
    await expect(canvas.getByRole('heading', { name: trailer.title })).toBeVisible();
    await expect(canvas.getByRole('link', { name: messages.watchOnYouTube })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    );
    await expect(canvasElement.querySelector('iframe')).toBeNull();
    await expect(canvas.queryByRole('img', { name: screenshot.title })).not.toBeInTheDocument();
  },
};

export const Filmstrip: Story = {
  args: {
    navigation: 'filmstrip',
    renderThumbnail: () => <img src={observatory} alt="" />,
  },
};

export const SingleVideo: Story = { args: { entries: [trailer] } };
export const Empty: Story = { args: { entries: [] } };

export const ExternalOnly: Story = {
  args: {
    entries: [
      {
        id: 'external-only',
        kind: 'video',
        title: 'Example video',
        source: { provider: 'external', href: 'https://vimeo.com/76979871' },
      },
    ],
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Watch on vimeo.com' })).toHaveAttribute(
      'href',
      'https://vimeo.com/76979871',
    );
    await expect(canvas.queryByRole('button', { name: messages.loadVideo })).not.toBeInTheDocument();
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};
