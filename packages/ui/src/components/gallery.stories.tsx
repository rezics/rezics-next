import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support';
import { Gallery, type GalleryEntry, type GalleryMessages } from './gallery';
import { useState } from 'react';
import { MediaPlaybackControls } from './media-playback-controls';
import { MediaImage } from './media-image';

const messages = {
  label: 'Gallery',
  choose: 'Choose media',
  previous: 'Previous media',
  next: 'Next media',
  empty: 'No media to show.',
  fullscreen: 'Enter fullscreen',
  exitFullscreen: 'Exit fullscreen',
  play: 'Play',
  pause: 'Pause',
  seek: 'Playhead',
  mute: 'Mute',
  unmute: 'Unmute',
  volume: 'Volume',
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
    await expect(canvasElement.querySelector('iframe')).toBeNull();
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(next).toHaveFocus();
    await expect(canvas.getByRole('heading', { name: trailer.title })).toBeVisible();
    await expect(canvas.getByRole('link', { name: messages.watchOnYouTube })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    );
    await expect(await canvas.findByTitle(trailer.title)).toBeVisible();
    await expect(canvas.queryByRole('img', { name: screenshot.title })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: messages.previous }));
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};

export const Filmstrip: Story = {
  args: {
    navigation: 'filmstrip',
    renderThumbnail: () => <img src={observatory} alt="" />,
  },
};

export const SingleVideo: Story = {
  args: { entries: [trailer] },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const player = await canvas.findByTitle<HTMLIFrameElement>(trailer.title);
    const source = new URL(player.src);
    await expect(source.origin).toBe('https://www.youtube-nocookie.com');
    await expect(source.searchParams.get('origin')).toBe(window.location.origin);
    await expect(source.searchParams.get('autoplay')).not.toBe('1');
    await expect(source.searchParams.get('controls')).toBe('0');
    player.dispatchEvent(new Event('error'));
    const retry = await canvas.findByRole('button', { name: messages.retry });
    await expect(player).not.toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: messages.watchOnYouTube })).toBeVisible();
    await userEvent.click(retry);
    await expect(await canvas.findByTitle(trailer.title)).toHaveAttribute('src', source.href);
  },
};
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
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};

// Keep playback and scrubbing coverage independent of network access to the provider.
function PlaybackFixture() {
  const [revision, setRevision] = useState(0);
  const [player] = useState(() => {
    let state = 2;
    let seconds = 7;
    let muted = false;
    let volume = 70;
    const changed = () => setRevision((value) => value + 1);
    return {
      playVideo() {
        state = 1;
        changed();
      },
      pauseVideo() {
        state = 2;
        changed();
      },
      getPlayerState: () => state,
      getDuration: () => 122,
      getCurrentTime: () => seconds,
      seekTo(value: number) {
        seconds = value;
        changed();
      },
      mute() {
        muted = true;
        changed();
      },
      unMute() {
        muted = false;
        changed();
      },
      isMuted: () => muted,
      getVolume: () => volume,
      setVolume(value: number) {
        volume = value;
        changed();
      },
      destroy() {},
    };
  });
  return <MediaPlaybackControls labels={messages} player={player} revision={revision} />;
}

export const PlaybackBar: Story = {
  render: () => <PlaybackFixture />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: messages.play }));
    await userEvent.click(await canvas.findByRole('button', { name: messages.pause }));
    const seek = canvas.getByRole('slider', { name: messages.seek });
    await fireEvent.change(seek, { target: { value: '8' } });
    await expect(seek).toHaveAttribute('aria-valuetext', '0:08');
    await userEvent.click(canvas.getByRole('button', { name: messages.mute }));
    await expect(await canvas.findByRole('button', { name: messages.unmute })).toBeVisible();
    await expect(canvas.getByRole('button', { name: messages.play })).toBeVisible();
  },
};
