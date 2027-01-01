import { useState, useSyncExternalStore } from 'react';
import { atlasTarget } from '@rezics/document/atlas';
import { ExplorationGroup } from '../../../atlas/exploration-library';
import { emptyRun, markTarget, saveRun } from '../../../atlas/progress-model';
import { ProgressStore } from '../../../atlas/progress-store';
import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { mapDefinition } from '@rezics/document';
import { atlasHref } from '../../../atlas/address';
import { ExactRevisionView } from '../../../threads/exact-revision-view';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { preparedPostReading } from '../post-reading-fixtures';
import { WorldsSite } from './worlds-site';
import { AtlasReader } from '../../../atlas/reader';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';
import { AtlasJourney } from './atlas-journey';
import { crossings, routes } from './lantern-transfer';
import { town } from './lantern-bay';
import { atlas, drawings, station } from './lantern-atlas';

function WorldAtlas({ unavailable }: { unavailable: boolean }) {
  return (
    <PatternStory visitor="Signed Out" path={'/en/atlases/' + atlas.id}>
      <main className="mx-auto w-full max-w-5xl space-y-3 px-3 py-6">
        <h1 className="text-xl font-semibold">{atlas.title}</h1>
        <p>{atlas.description}</p>
        <AtlasSourcePreview value={unavailable ? drawings.slice(0, 1) : drawings}>
          <AtlasReader atlas={atlas} view={unavailable ? { id: atlas.id, sheet: 'old-town' } : undefined} />
        </AtlasSourcePreview>
      </main>
    </PatternStory>
  );
}
const meta = {
  title: 'Community/Authoring/World atlas',
  id: 'pages-community-world-atlas',
  component: WorldAtlas,
  parameters: { layout: 'fullscreen' },
  args: { unavailable: false },
} satisfies Meta<typeof WorldAtlas>;
export default meta;
type Story = StoryObj<typeof meta>;

function Journal({ unavailable }: { unavailable: boolean }) {
  const [store] = useState(() => {
    const store = new ProgressStore(null, null);
    const book = store.snapshot().book;
    let run = { ...emptyRun(atlas.id), label: 'After midnight' };
    for (const marker of ['west', 'east', 'route', 'port', 'former-pier', 'reunion']) {
      run = markTarget(run, atlasTarget('bay', marker), 'toggle');
    }
    for (const marker of ['west', 'east']) run = markTarget(run, atlasTarget('old-town', marker), 'toggle');
    run = markTarget(run, 'shared:transfer', { note: 'Meet Mira at the entrance after the last train.' });
    store.edit(book, saveRun(book, run));
    return store;
  });
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  const detail = {
    ...atlas,
    definition: {
      ...atlas.definition,
      sheets: atlas.definition.sheets.map((sheet) =>
        sheet.key !== 'old-town'
          ? sheet
          : {
              ...sheet,
              bindings: sheet.bindings.map((binding) =>
                binding.marker === 'hall' ? { ...binding, from: 4, branch: 'Night train' } : binding,
              ),
            },
      ),
      events: [],
    },
  };
  return (
    <PatternStory visitor="Signed Out" path="/en/library/exploration">
      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-xl font-semibold">{m.atlas_entry_exploration()}</h1>
        <AtlasSourcePreview value={unavailable ? drawings.slice(0, 1) : drawings}>
          <ExplorationGroup
            atlasId={atlas.id}
            detail={detail}
            map={null}
            runs={state.book.local.runs}
            session={{ store, identity: 'journal', ...state }}
            current={{ status: 'ready', retry: () => {} }}
          />
        </AtlasSourcePreview>
      </main>
    </PatternStory>
  );
}

export const SavedPlace: Story = { render: (args) => <Journal {...args} /> };
export const WithdrawnMap: Story = { args: { unavailable: true }, render: (args) => <Journal {...args} /> };

export const LastTrain: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    // Session admission can replace the initial drawing before its image becomes ready.
    const pin = await waitFor(
      () => within(page.getByRole('region', { name: town.title })).getByRole('button', { name: 'Old Town' }),
      { timeout: 6500 },
    );
    await userEvent.click(pin);
    const checkbox = () => page.getByRole('checkbox', { name: m.subject_map_visited() });
    const checked = (checkbox() as HTMLInputElement).checked;
    if (!checked) await userEvent.click(checkbox());
    await userEvent.click(page.getByRole('button', { name: 'Old Town · Platform 6' }));
    const floor = within(await page.findByRole('region', { name: station.title }));
    await expect(floor.queryByRole('button', { name: 'The missing driver' })).toBeNull();
    await userEvent.click(await floor.findByRole('button', { name: 'Main entrance' }, { timeout: 6500 }));
    await expect(checkbox()).toBeChecked();
    if (!checked) await userEvent.click(checkbox());
    await userEvent.click(page.getByRole('button', { name: m.atlas_reader_back() }));
    await expect(await page.findByRole('region', { name: town.title })).toBeVisible();
  },
};
export const WithdrawnSource: Story = {
  args: { unavailable: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await waitFor(() => expect(page.getByText(m.atlas_reader_unavailable())).toBeVisible());
    await expect(page.getByRole('button', { name: m.document_image_retry() })).toBeEnabled();
    await expect(page.queryByText('Main entrance')).toBeNull();
  },
};

export const Explore: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed In" path="/atlases?scope=mine&cursor=more">
      <AtlasJourney unavailable={unavailable} atlas={atlas} drawings={drawings} />
    </PatternStory>
  ),
};

export const ExplorationReturn: Story = {
  ...Explore,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const exploration = await page.findByRole('link', { name: m.atlas_entry_exploration() });
    await expect(exploration).toHaveAttribute('href', localizeHref('/library/exploration'));
    exploration.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: m.atlas_entry_exploration() });
    const back = page.getByRole('link', { name: m.atlas_gallery_mine() });
    await expect(back.getAttribute('href')).toContain('cursor=more');
    await userEvent.click(back);
    await waitFor(() => expect(page.getByRole('link', { name: m.atlas_entry_exploration() })).toHaveFocus());
  },
};

export const SharedPlace: Story = {
  render: ({ unavailable }) => (
    <WorldsSite
      visitor="Signed Out"
      path={atlasHref({
        id: atlas.id,
        revision: atlas.revision,
        sheet: 'old-town',
        at: -5,
        branch: 'Ferry',
        marker: 'east',
      }).replace(/^\/[^/]+/, '')}
    >
      <AtlasJourney unavailable={unavailable} atlas={atlas} drawings={drawings} guest />
    </WorldsSite>
  ),
};

// Main serves the cited revision even after a newer version of the Post has appeared.
export const SourceRevision: Story = {
  render: () => {
    const { source, map, image } = drawings[1]!;
    const { revision } = preparedPostReading(1);
    const post = {
      ...revision.revision,
      id: source.postId,
      revisionId: source.revisionId,
      threadId: image!.containerId,
      mediaIds: [image!.id],
      body: {
        ...revision.revision.body,
        doc: {
          type: 'doc',
          content: [
            {
              type: 'extensionBlock',
              attrs: {
                id: source.occurrenceId,
                definition: mapDefinition,
                version: '1',
                payload: map,
                fallback: map.title,
              },
            },
          ],
        },
      },
    };
    return (
      <PatternStory visitor="Signed Out" path={exactRevisionHref(source, getLocale())}>
        <main className="mx-auto w-full max-w-5xl space-y-3 px-3 py-6">
          <ExactRevisionView
            identity={source}
            page={{
              ...revision,
              revision: post,
              thread: { ...revision.thread, id: post.threadId, title: 'Finding the ferry', differentHead: true },
              documentMedia: { kind: 'ready', images: new Map([[image!.id, image!]]) },
            }}
          />
        </main>
      </PatternStory>
    );
  },
};

export const FindTheTransfer: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed Out" path={'/atlases/' + crossings.id}>
      <AtlasJourney atlas={crossings} drawings={routes} unavailable={unavailable} guest />
    </PatternStory>
  ),
};

export const PublicDirectory: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed Out" path="/atlases">
      <AtlasJourney atlas={crossings} drawings={routes} unavailable={unavailable} guest />
    </PatternStory>
  ),
};

export const MyWorlds: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed In" path="/atlases?scope=mine">
      <AtlasJourney atlas={atlas} drawings={drawings} unavailable={unavailable} workspace="mine" />
    </PatternStory>
  ),
};
export const EmptyWorkspace: Story = {
  render: ({ unavailable }) => (
    <PatternStory visitor="Signed In" path="/atlases?scope=mine">
      <AtlasJourney atlas={atlas} drawings={drawings} unavailable={unavailable} workspace="empty" />
    </PatternStory>
  ),
};

export const TransferReturn: Story = {
  ...PublicDirectory,
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    const main = within(await screen.findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: visitedPageName('next') }));
    await expect(main.queryByRole('link', { name: m.atlas_entry_exploration() })).toBeNull();
    const opening = await main.findByRole('link', { name: crossings.title });
    opening.focus();
    await userEvent.keyboard('{Enter}');
    const find = await main.findByRole('searchbox', { name: m.subject_map_find_place() });
    await userEvent.type(find, 'platform 6');
    const markers = within(main.getByRole('group', { name: m.subject_map_markers() }));
    const transfer = markers.getByRole('button', { name: /^Old Town/ });
    await userEvent.keyboard('{ArrowDown}');
    await expect(transfer).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const locate = await main.findByRole('button', { name: m.subject_map_locate() }, { timeout: 6500 });
    await waitFor(() => expect(locate).toBeEnabled(), { timeout: 6500 });
    await userEvent.click(locate);
    const portal = main.getByRole('button', { name: 'Old Town · Platform 6' });
    portal.focus();
    await userEvent.keyboard('{Enter}');
    await main.findByRole('region', { name: station.title });
    await expect(main.queryByText('The missing driver')).toBeNull();
    const back = main.getByRole('button', { name: m.atlas_reader_back() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await main.findByRole('button', { name: 'Old Town · Platform 6' });
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(main.getByRole('searchbox', { name: m.subject_map_find_place() })).toHaveValue('platform 6');
    await expect(await main.findByText('200%')).toBeVisible();
    const directory = main.getByRole('link', { name: m.atlas_gallery_title() });
    await expect(directory.getAttribute('href')).toContain('cursor=more');
    await userEvent.click(directory);
    const link = await main.findByRole('link', { name: crossings.title });
    await waitFor(() => expect(link).toHaveFocus());
  },
};
