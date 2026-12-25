import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import type { Release } from '@rezics/definitions';
import { ArtworkReaderContext } from '../../../features/catalogue/subject-artwork/session';
import { SubjectGallery, type SubjectGalleryMessages } from '../../../features/catalogue/subject-gallery/view';
import type { Stmt } from '../../../features/pages/shared';
import type { Subject } from '../../../subject/read-contract';

const imageProperty = 'rezics:galleryImage';
const videoProperty = 'rezics:galleryVideo';
const type = 'schema:VideoGame';
const selectedVideo = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const selectedImage = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const definitions = {
  types: { [type]: { properties: [imageProperty, videoProperty] } },
  properties: {
    [imageProperty]: { datatype: 'media' },
    [videoProperty]: { datatype: 'wikibase-item', targets: ['rezics:VideoWork'] },
  },
} as unknown as Pick<Release, 'types' | 'properties'>;
const messages: SubjectGalleryMessages = {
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
  entryTitle: (purpose, index) => `${purpose[0]!.toUpperCase()}${purpose.slice(1)} ${index}`,
  imageLabel: (purpose) => (purpose === 'screenshot' ? 'Screenshot' : 'Image'),
};

const value = (id: string, data_type: string, content: unknown) => ({
  property: { id, data_type },
  value: { type: 'value', content },
});
const screenshot: Stmt = {
  id: 'gallery-screenshot',
  rank: 'normal',
  ...value(imageProperty, 'media', selectedImage),
  qualifiers: [
    value('schema:position', 'string', '1'),
    value('rezics:galleryImagePurpose', 'string', 'screenshot'),
    value('rezics:galleryCaption', 'monolingualtext', { language: 'en', text: 'The observatory at dusk' }),
  ],
  references: [],
};
const trailer: Stmt = {
  id: 'gallery-external',
  rank: 'normal',
  ...value(videoProperty, 'wikibase-item', selectedVideo),
  qualifiers: [
    value('rezics:galleryVideoPurpose', 'string', 'trailer'),
    value('rezics:galleryCaption', 'monolingualtext', { language: 'en', text: 'Launch trailer' }),
    value('rezics:galleryCredit', 'string', 'The Observatory collective'),
  ],
  references: [],
};
const concealed: Stmt = {
  ...trailer,
  id: 'gallery-concealed',
  qualifiers: [
    value('rezics:spoilerLevel', 'quantity', { amount: '2', unit: '1' }),
    value('rezics:galleryCaption', 'monolingualtext', { language: 'en', text: 'Concealed scene title' }),
  ],
};

function Example({ sparse = false }: { sparse?: boolean }) {
  const subject = useMemo(
    () =>
      ({
        id: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
        type,
        labels: { en: 'Observatory Signal' },
        statements: {
          [imageProperty]: sparse ? [] : [screenshot],
          [videoProperty]: [concealed, trailer],
        },
      }) as unknown as Subject,
    [sparse],
  );
  const attempts = useRef(0);
  const [pending, setPending] = useState<() => void>();
  return (
    <ArtworkReaderContext.Provider
      value={{
        incarnation: 1,
        readMember: async () => ({
          kind: 'video',
          choices: [{ statement: 'source', source: { provider: 'youtube', id: 'M7lc1UVf-VE' } }],
        }),
        read: async (id) => {
          if (id === selectedImage && attempts.current++ === 1)
            await new Promise<void>((settle) => setPending(() => settle));
          return { kind: 'unavailable' };
        },
      }}
    >
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
        <h1 className="text-xl font-semibold">Observatory Signal</h1>
        <SubjectGallery
          subject={subject}
          related={{
            [selectedVideo]: { type: 'rezics:VideoWork', labels: { en: 'Observatory Signal · A light above the sea' } },
          }}
          definitions={definitions}
          reader={{ spoilerLevel: 0, suitability: 'show' }}
          locale="en"
          messages={messages}
        />
        {pending ? (
          <button
            onClick={() => {
              pending();
              setPending(undefined);
            }}
          >
            Complete the simulated image read
          </button>
        ) : null}
      </main>
    </ArtworkReaderContext.Provider>
  );
}

const meta = {
  title: 'Catalogue/Presentation/Subject Gallery',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InaccessibleImageAndVideo: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('Concealed scene title')).not.toBeInTheDocument();
    await expect(canvasElement.querySelector('picture,iframe')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'View artwork' }));
    const retry = await canvas.findByRole('button', { name: 'Retry' });
    await userEvent.click(retry);
    await expect(canvas.getByRole('button', { name: 'Complete the simulated image read' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Next media' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Complete the simulated image read' }));
    await expect(canvas.getByRole('heading', { name: 'Launch trailer' })).toBeVisible();
    await expect(canvas.getByText('The Observatory collective')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    await expect(canvasElement.querySelector('picture')).toBeNull();
  },
};
export const SingleVideo: Story = { args: { sparse: true } };
