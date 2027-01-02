import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnonymousSessionContext } from '../../../session/query';
import { sampleStream } from '../../support/video-stream';
import { visitedPageName } from '../../support/visited-page-name';
import { PassageFields } from '../../../video/passage-fields';
import type { Passage } from '../../../video/passage';
import { m } from '../../../paraglide/messages.js';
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

const stream = sampleStream(selectedVideo);
const timelineId = stream.source.timelineId;
const statementId = '0192f3a0-6c1e-7b2a-9d4e-000000000025';
const secondStatement = '0192f3a0-6c1e-7b2a-9d4e-000000000026';
type State =
  | 'external'
  | 'mixed'
  | 'paged'
  | 'failed'
  | 'withheld'
  | 'unavailable'
  | 'empty'
  | 'retired'
  | 'replaced'
  | 'timed';
function fixture(state: State): VideoReader {
  let reads = 0;
  const hosted = state === 'mixed' || state === 'failed';
  return {
    async resolve({ reference, occurrence, use, spoilerLevel, cursor }) {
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
      if (state === 'paged') {
        const count = cursor === 'empty' ? 0 : cursor === 'archive' ? 1 : 12;
        return {
          blocked: false,
          watch: Array.from({ length: count }, (_, index) => {
            const id = cursor === 'archive' ? 213 : 201 + index;
            return {
              statementId: `0192f3a0-6c1e-7b2a-9d4e-000000000${id}`,
              url: `https://studio.example/observatory/${id}`,
              edition: `Preview ${id}`,
            };
          }),
          sources: cursor ? [] : [stream.source],
          nextCursor: !cursor ? 'empty' : cursor === 'empty' ? 'archive' : null,
        };
      }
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
                  ...(state === 'timed' && { timelineId }),
                },
                ...(hosted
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
        sources: hosted ? [stream.source] : [],
      };
    },
    async begin(input, options) {
      if (state !== 'mixed') throw new Error('Simulated delivery failure');
      return stream.begin(input, options);
    },
    async appearances() {
      return { items: [], nextCursor: null };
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

export const SourcePages: Story = {
  tags: ['!dev', 'interaction'],
  args: { sparse: true, state: 'paged' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const open = await canvas.findByRole('button', { name: /Choose a cut or source$/ });
    await userEvent.click(open);
    const dialog = await body.findByRole('dialog', { name: 'Choose a cut or source' });
    const sources = within(dialog);
    const move = async (page: number) => {
      const control = await sources.findByRole('button', { name: visitedPageName(page, { locale: 'en' }) });
      control.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(dialog.querySelector('[aria-current="page"]')).toHaveTextContent(String(page)));
    };
    const choices = () => dialog.querySelectorAll('[data-slot="video-choice"]');
    await waitFor(() => expect(choices()).toHaveLength(12));
    await move(2);
    await expect(choices()).toHaveLength(1);
    await expect(sources.getByText('Preview 212')).toBeVisible();
    await move(3);
    await expect(await sources.findByText('Preview 213')).toBeVisible();
    await move(2);
    await expect(sources.getByText('Preview 212')).toBeVisible();
    await move(1);
    await expect(choices()).toHaveLength(12);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(open).toHaveFocus());
  },
};

export const MultipleSources: Story = {
  args: { sparse: true, state: 'mixed' },
  parameters: {
    docs: {
      description: {
        story:
          'Play Apple’s public Bip Bop HLS test stream, switch quality, enable captions or jump to the second chapter.',
      },
    },
  },
};
export const PreviewSourceFilters: Story = {
  tags: ['!dev', 'interaction'],
  args: { sparse: true, state: 'mixed' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const open = await canvas.findByRole('button', { name: /Choose a cut or source$/ });
    await expect(canvas.queryByRole('button', { name: /^Load YouTube player/ })).toBeNull();
    await userEvent.click(open);
    const sources = within(await body.findByRole('dialog', { name: 'Choose a cut or source' }));
    await userEvent.click(await sources.findByRole('button', { name: 'Filter by language or captions' }));
    await userEvent.click(await body.findByRole('checkbox', { name: 'Closed captions' }));
    await expect(body.getByRole('checkbox', { name: 'Closed captions' })).toBeChecked();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(sources.getByRole('button', { name: /^REZICS/, description: 'Play on REZICS' })).toBeVisible(),
    );
    await expect(sources.queryByRole('button', { name: /^Load YouTube player/ })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(open).toHaveFocus());
    await userEvent.click(open);
    await waitFor(() => expect(body.getByRole('button', { name: /^Load YouTube player/ })).toBeVisible());
    await expect(canvasElement.querySelector('video,iframe')).toBeNull();
  },
};

export const StreamFailure: Story = {
  args: { sparse: true, state: 'failed' },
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
    await expect(await canvas.findByRole('link', { name: /Watch on YouTube.*00:08/ })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE&t=8s',
    );
    await expect(canvas.getByText('On YouTube, playback continues past the end of this clip.')).toBeVisible();
    await expect(canvasElement.querySelector('iframe')).toBeNull();
  },
};

function PassageExample() {
  const [value, change] = useState<Passage | undefined>({ timelineId, exact: false, start: '00:08', end: '00:09' });
  const reader = useMemo<VideoReader>(
    () => ({
      ...fixture('mixed'),
      async resolve({ reference, cursor }) {
        if (reference.subjectId !== selectedVideo || reference.startMs !== undefined || reference.endMs !== undefined)
          throw new Error('Unexpected passage');
        if (!cursor) return { sources: [], watch: [], nextCursor: 'later-cut', blocked: false };
        if (cursor !== 'later-cut') throw new Error('Unexpected cut cursor');
        return { sources: [stream.source], watch: [], nextCursor: null, blocked: false };
      },
    }),
    [],
  );
  return (
    <VideoReaderContext.Provider value={reader}>
      <div className="mx-auto max-w-lg p-4">
        <PassageFields subjectId={selectedVideo} use="embed" value={value} change={change} />
      </div>
    </VideoReaderContext.Provider>
  );
}
export const SavedVideoTimes: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PassageExample />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.document_video_check_time() }));
    const start = await canvas.findByRole('textbox', { name: m.document_video_start() });
    expect(start).toHaveValue('00:08');
    expect(start).toHaveFocus();
    expect(canvas.getByRole('textbox', { name: m.document_video_end() })).toHaveValue('00:09');
    await userEvent.click(canvas.getByRole('button', { name: m.document_video_choose() }));
    expect(await canvas.findByText(stream.source.label)).toBeVisible();
  },
};
