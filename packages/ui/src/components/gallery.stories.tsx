import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyImage } from '../../../../scripts/storybook/media.ts';
import { withSurface } from '../stories/support';
import { Gallery, type GalleryEntry, type GalleryMessages } from './gallery';
import { MediaImage } from './media-image';

const messages = {
  label: 'Gallery',
  choose: 'Choose media',
  previous: 'Previous media',
  next: 'Next media',
  empty: 'No media to show.',
  fullscreen: 'Enter fullscreen',
  exitFullscreen: 'Exit fullscreen',
} satisfies GalleryMessages;

const screenshot = {
  id: 'observatory',
  kind: 'image',
  purpose: 'screenshot',
  title: 'The observatory at dusk',
} as const;
const trailer = {
  id: 'trailer',
  kind: 'work',
  medium: 'video',
  title: 'Sample video',
} satisfies GalleryEntry;
const observatory = new URL('../stories/gallery-observatory.webp', import.meta.url).href;

const meta = {
  title: 'Media/Gallery',
  component: Gallery,
  decorators: [withSurface],
  args: {
    messages,
    entries: [screenshot, trailer],
    renderWork: (entry) => (
      <a className="ui-control inline-flex items-center underline" href="#sample-video">
        {entry.title}
      </a>
    ),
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
    await expect(canvasElement.querySelector('iframe')).toBeNull();
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(next).toHaveFocus();
    await expect(canvas.getByRole('heading', { name: trailer.title })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: trailer.title })).toBeVisible();
    await expect(canvasElement.querySelector('iframe')).toBeNull();
    await expect(canvas.queryByRole('img', { name: screenshot.title })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: messages.previous }));
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};

export const Filmstrip: Story = {
  render: (args, { globals }) => {
    const image = (key: string) => storyImage(key, globals.media);
    const frames = ['mountains', 'garden', 'bridge', 'wave'].map((id) => ({
      id,
      kind: 'image' as const,
      title: image(id).alt,
    }));
    return (
      <Gallery
        {...args}
        entries={[...frames, trailer]}
        navigation="filmstrip"
        renderImage={({ id, title }) => <img src={image(id).src} alt={title} className="size-full object-contain" />}
        renderThumbnail={({ id }) => <img src={image(id).src} alt="" />}
      />
    );
  },
};

export const SingleVideo: Story = { args: { entries: [trailer] } };
export const Empty: Story = { args: { entries: [] } };
