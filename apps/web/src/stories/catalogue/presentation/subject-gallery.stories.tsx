import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnonymousSessionContext } from '../../../session/query';
import { VideoView } from '../../../video/view';
import { VideoReaderContext, type VideoReader } from '../../../video/sources';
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
    [videoProperty]: {
      datatype: 'wikibase-item',
      targets: ['rezics:VideoWork'],
      relation: { group: 'membership', slotKey: 'wdt:P642' },
    },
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
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000009',
  rank: 'normal',
  ...value(videoProperty, 'wikibase-item', selectedVideo),
  qualifiers: [
    value('rezics:galleryVideoPurpose', 'string', 'trailer'),
    value('wdt:P642', 'wikibase-item', '0192f3a0-6c1e-7b2a-9d4e-000000000033'),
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

const timelineId = '0192f3a0-6c1e-7b2a-9d4e-000000000022';
const statementId = '0192f3a0-6c1e-7b2a-9d4e-000000000025';
const secondStatement = '0192f3a0-6c1e-7b2a-9d4e-000000000026';
type State = 'external' | 'mixed' | 'withheld' | 'unavailable' | 'empty' | 'retired' | 'replaced' | 'timed';
function fixture(state: State): VideoReader {
  let reads = 0;
  return {
    async resolve({ reference, occurrence, use, spoilerLevel }) {
      if (state === 'unavailable') throw new Error('Simulated read failure');
      if (
        use !== 'embed' ||
        reference.subjectId !== selectedVideo ||
        (state === 'timed'
          ? reference.timelineId !== timelineId || spoilerLevel !== 1
          : occurrence?.statementId !== trailer.id || spoilerLevel !== 0)
      )
        throw new Error('Unexpected selection');
      reads++;
      const blocked = state === 'withheld' || (state === 'retired' && reads > 1);
      return {
        blocked,
        watch:
          blocked || state === 'empty'
            ? []
            : [
                {
                  statementId: state === 'replaced' && reads > 1 ? secondStatement : statementId,
                  url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
                  timelineId,
                },
                ...(state === 'mixed'
                  ? [
                      {
                        statementId: secondStatement,
                        url: 'https://studio.example/observatory',
                        edition: 'Theatrical cut',
                        audio: ['ja'],
                      },
                    ]
                  : []),
              ],
        nextCursor: null,
        sources:
          state === 'mixed'
            ? [
                {
                  subjectId: selectedVideo,
                  featured: true,
                  label: 'Festival cut',
                  revision: 1,
                  durationMs: 96000,
                  publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
                  timelineId,
                  packageRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
                  tracks: [
                    { id: 1, kind: 'video', height: 720, width: 1280 },
                    { id: 2, kind: 'audio', language: 'en' },
                    { id: 3, kind: 'subtitle', language: 'fr', captions: true },
                  ],
                },
              ]
            : [],
      };
    },
    async begin() {
      throw new Error('Simulated delivery failure');
    },
  };
}

function Example({
  sparse = false,
  state = 'external',
  vacant = false,
}: {
  sparse?: boolean;
  state?: State;
  vacant?: boolean;
}) {
  const [client] = useState(() => new QueryClient());
  const reader = useMemo(() => fixture(state), [state]);
  const subject = useMemo(
    () =>
      ({
        id: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
        type,
        labels: { en: 'Observatory Signal' },
        context: '00000000-0000-8000-8000-000000000000',
        statements: {
          [imageProperty]: sparse ? [] : [screenshot],
          [videoProperty]: vacant ? [] : [concealed, trailer],
        },
      }) as unknown as Subject,
    [sparse, vacant],
  );
  const attempts = useRef(0);
  const [pending, setPending] = useState<() => void>();
  return (
    <QueryClientProvider client={client}>
      <AnonymousSessionContext.Provider value={true}>
        <VideoReaderContext.Provider value={reader}>
          <ArtworkReaderContext.Provider
            value={{
              incarnation: 1,
              read: async (id) => {
                if (id === selectedImage && attempts.current++ === 1)
                  await new Promise<void>((settle) => setPending(() => settle));
                return { kind: 'unavailable' };
              },
            }}
          >
            <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
              <h1 className="text-xl font-semibold">Observatory Signal</h1>
              {state === 'timed' ? (
                <VideoView
                  reference={{ subjectId: selectedVideo, timelineId, startMs: 8420, endMs: 9600 }}
                  title="Launch trailer"
                  locale="en"
                  context={subject.context}
                  spoilerLevel={1}
                  embed
                />
              ) : (
                <SubjectGallery
                  subject={subject}
                  related={{
                    [selectedVideo]: {
                      type: 'rezics:VideoWork',
                      labels: { en: 'Observatory Signal · A light above the sea' },
                    },
                  }}
                  definitions={definitions}
                  reader={{ spoilerLevel: 0, suitability: 'show' }}
                  locale="en"
                  messages={messages}
                  {...(vacant && {
                    galleryHref: '/en/subjects/0192f3a0-6c1e-7b2a-9d4e-000000000001/observatory-signal/gallery',
                    browse: true,
                  })}
                />
              )}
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
        </VideoReaderContext.Provider>
      </AnonymousSessionContext.Provider>
    </QueryClientProvider>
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

export const MultipleSources: Story = {
  args: { sparse: true, state: 'mixed' },
  parameters: {
    docs: { description: { story: 'The simulated stream fails on activation. No provider loads until selected.' } },
  },
};
export const WithdrawnWork: Story = { args: { sparse: true, state: 'withheld' } };
export const FailedSourceRead: Story = { args: { sparse: true, state: 'unavailable' } };
export const WithoutPublication: Story = { args: { sparse: true, state: 'empty' } };

export const RemovedBeforeOpening: Story = {
  args: { sparse: true, state: 'retired' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Check YouTube link' }));
    await expect(await canvas.findByText('Playback isn’t available here.')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Watch on YouTube' })).toBeNull();
    await expect(canvasElement.querySelector('input[type=file],iframe')).toBeNull();
  },
};
export const AddFirstVideo: Story = { args: { sparse: true, vacant: true } };

export const ReplacedWatchStatement: Story = {
  args: { sparse: true, state: 'replaced' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Check YouTube link' }));
    await expect(await canvas.findByText('Playback access changed. Check the available sources.')).toBeVisible();
    await expect(canvasElement.querySelector('a[href*="youtube"],iframe')).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: 'Check YouTube link' }));
    await expect(await canvas.findByRole('link', { name: 'Watch on YouTube' })).toBeVisible();
  },
};

export const TimedWatchLink: Story = {
  args: { state: 'timed' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('a[href*="youtube"],iframe')).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: 'Check YouTube link' }));
    await expect(await canvas.findByRole('link', { name: /Watch on YouTube.*00:08/ })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE&t=8s',
    );
    await expect(canvas.getByText('On YouTube, playback continues past the end of this clip.')).toBeVisible();
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};
