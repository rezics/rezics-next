import type { Meta, StoryObj } from '@storybook/react-vite';
import { journal, scope, setSyncEnabled } from '@rezics/account-sync/core';
import { encodeVideoPosition, videoPositionId, type VideoPosition } from '@rezics/operations/account-sync';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { VideoView } from '../../../video/view';
import { WatchLayout } from '../../../video/watch-layout';
import { VideoReaderContext } from '../../../video/sources';
import { storyVideoReader, trailerStream } from '../../support/video-reader';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareSyncEntries } from '../../../kernel/fake/account-sync';
import { prepareIndependentSession } from '../../../kernel/fake/library-continue';
import { videoPositionCopy } from '../../../library/continue/video-position-copy';
import { videoPositionSync } from '../../../library/continue/video-position-sync';
import { VideoPositionControls } from '../../../library/video-positions';
import { getLocale } from '../../../paraglide/runtime.js';
import { videoTime } from '../../../video/links';
import { PageStory, PatternStory } from '../../page';

const meta = {
  title: 'Library/Continue/Video positions',
  id: 'pages-library-video-positions',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'reading_progress', 'collections', 'application_data'],
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const viewer = '019ab13c-520b-7b4e-a045-d352b233f214';
const trailer: VideoPosition = {
  subjectId: '019ab1ba-cb3e-701e-83fe-8b8450d6ef02',
  timelineId: '019ab468-29f7-76f6-b817-9112b1a3a751',
  title: 'Harbour Lights',
  positionMs: 42137,
  durationMs: 70000,
  savedAt: Date.UTC(2026, 11, 28, 13, 4),
};
const titles = [
  'Harbour Lights',
  'The Gull and the Ferry',
  'Rain on the breakwater · Recording the orchestra at Port Isaac',
  'Behind the scenes with the lighthouse keepers',
  'The Northern Crossing',
  'Estuary at dusk',
  'Harbour Lights',
];
const rows = titles.map((title, i) => ({
  ...trailer,
  title,
  ...(i > 0 && i < 6 && { subjectId: '019ab1ba-cb3e-701e-83fe-8b8450d6ef1' + i }),
  timelineId: i === 0 ? trailer.timelineId : '019ab468-29f7-76f6-b81' + i + '-9112b1a3a751',
  savedAt: trailer.savedAt - i * 3600000,
  positionMs: [42137, 8400, 462000, 3572000, 10200, 0, 51009][i]!,
  durationMs: [70000, 91500, 860000, 4920000, 25000, 165000, 72000][i]!,
}));

// Only the dedicated fixture account is touched. Seed the same installed journey a second device uses.
function prepare(items: VideoPosition[], other?: VideoPosition) {
  return async () => {
    const adapter = videoPositionSync(viewer);
    const signal = new AbortController().signal;
    const key = scope(adapter);
    const local = await adapter.read(signal);
    const seeded = await Promise.all(
      items.map(async (row) => ({
        id: await videoPositionId(viewer, row),
        value: encodeVideoPosition(row),
        revision: 1,
      })),
    );
    const edits = new Map(seeded.map(({ id, value }) => [id, value]));
    await adapter.applyBatch!(
      Array.from(new Set([...local.keys(), ...edits.keys()]), (id) => ({
        id,
        prior: local.get(id) ?? null,
        next: edits.get(id) ?? null,
      })),
      signal,
    );
    const { stamp } = await journal(key, signal);
    await journal(key, signal, { stamp, rows: new Map() });
    setSyncEnabled(key, true);
    if (other) seeded[0]!.value = encodeVideoPosition(other);
    return prepareSyncEntries(viewer, adapter.area, seeded);
  };
}

function directory() {
  return (
    <PageStory
      path="/library/continue#video-positions"
      accountId={viewer}
      visitor="Signed In"
      credentialMode="session"
      prepareFixture={() => prepareIndependentSession('measures')}
    />
  );
}

export const SavedCuts: Story = {
  name: 'Find the original trailer and its recut',
  beforeEach: prepare(rows),
  render: directory,
};

export const Conflict: Story = {
  name: 'Choose between two devices on the same cut',
  beforeEach: prepare([trailer], { ...trailer, positionMs: 42991 }),
  render: directory,
};

const { subjectId, timelineId, durationMs } = trailerStream.source;
export const Playback: Story = {
  name: 'Resume or save a different moment',
  parameters: {
    docs: {
      description: {
        story:
          'Start Apple’s Bip Bop test stream and open the bookmark. Resume at 00:42.137 or save the current time on this device.',
      },
    },
  },
  beforeEach: prepare([{ ...trailer, subjectId, timelineId, durationMs }]),
  render: () => (
    <PatternStory visitor="Signed In" accountId={viewer}>
      {/* Keep enough scroll room below the pinned cut to align the theater with the top edge. */}
      <WatchLayout className="mx-auto max-w-2xl p-4 [&_[data-slot=video-activation]]:content-start [&_[data-slot=video-activation]:has([data-theater])]:min-h-dvh">
        <VideoReaderContext.Provider value={storyVideoReader}>
          <VideoView
            reference={{ subjectId, timelineId }}
            context={PAGE_GLOBAL_CONTEXT}
            title={trailer.title}
            caption={<h2 className="text-lg font-semibold">{trailer.title}</h2>}
            locale={getLocale()}
            standaloneHref={'/' + getLocale() + '/subjects/' + subjectId}
          />
        </VideoReaderContext.Provider>
      </WatchLayout>
    </PatternStory>
  ),
};

export const StaleClear: Story = {
  beforeEach: prepare([trailer]),
  render: () => (
    <PatternStory visitor="Signed In" accountId={viewer}>
      <VideoPositionControls
        target={{
          subjectId: trailer.subjectId,
          timelineId: trailer.timelineId,
          ticksPerSecond: 1000,
          durationTicks: trailer.durationMs,
        }}
        title={trailer.title}
        position={() => null}
        seek={() => {}}
      />
    </PatternStory>
  ),
  name: 'Interaction · a later save arrives during confirmation',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement }) => {
    const t = videoPositionCopy[getLocale()];
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: t.videos }));
    const positions = await body.findByRole('dialog');
    const remove = await within(positions).findByRole('button', { name: t.clear });
    remove.focus();
    await userEvent.keyboard('{Enter}');
    const review = await body.findByRole('alertdialog');
    const signal = new AbortController().signal;
    const id = await videoPositionId(viewer, trailer);
    const later = encodeVideoPosition({ ...trailer, positionMs: 42991 });
    await videoPositionSync(viewer).apply(id, encodeVideoPosition(trailer), later, signal);
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(positions).toHaveTextContent(videoTime(42991)));
    await expect(review).toHaveTextContent(videoTime(trailer.positionMs));
    await userEvent.click(within(review).getByRole('button', { name: t.clear }));
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull());
    await expect(await within(positions).findByText(t.changed)).toBeVisible();
    await expect((await videoPositionSync(viewer).read(signal)).get(id)).toBe(later);
  },
};
