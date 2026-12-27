import { chooseShelfView } from '../navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQueryClient, useSuspenseQuery, type QueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { Suspense } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Toaster } from '@rezics/ui/shadcn/toast';
import { createStoryFetch } from '../../../../.storybook/cloudflare-workers';
import { createRecordedKernelFetch } from '../../../kernel/fake';
import { collectionStoryMembers } from '../../../kernel/fake/collection-stories';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import entries from '../../../kernel/recorded/library-entries.json';
import entriesZhHans from '../../../kernel/recorded/library-entries-zh-Hans.json';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { PersonalLibraryCurrent } from '../../../library/shelf/personal-library-current';
import { personalLibraryAddress, readPersonalLibraryCurrent } from '../../../library/shelf/personal-library-server';
import { libraryStateLabel, libraryStateOptions } from '../../../library/profiles';
import {
  shelfDisplay,
  shelfHref,
  validateShelfSearch,
  type ShelfDisplay,
  type ShelfSearch,
} from '../../../library/shelf/shelf-params';
import { displayLibraryTitle } from '../../../library/title';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQuery } from '../../../session/query';
import type { Release } from '../../../subject/definitions';
import { subjectHref } from '../../../subject/subject-href';
import { PatternStory } from '../../page';

type FixtureState = 'recorded' | 'long-titles' | 'subject-unavailable';
const release = definitions.release as unknown as Release;
const filteredEntry = entries.libraryEntries.find((entry) => entry.state === 'planned')!;
const clients = new WeakMap<Element, QueryClient>();

const recordedCovers = new Map(collectionStoryMembers.map(({ subject }) => [subject.id, subject.cover]));

/** Match artwork by recorded Subject ID, including when a localized dataset uses different IDs. */
function illustrativeEntries(source: typeof entries, state: FixtureState) {
  return {
    ...source,
    libraryEntries: source.libraryEntries.map((entry, index) => ({
      ...entry,
      subject:
        state === 'subject-unavailable' && index === 0
          ? null
          : {
              ...entry.subject,
              cover: recordedCovers.get(entry.subject.id) ?? entry.subject.cover,
              label: {
                ...entry.subject.label,
                value:
                  state === 'long-titles'
                    ? Array.from({ length: 4 }, () => entry.subject.label.value).join(' — ')
                    : entry.subject.label.value,
              },
            },
    })),
  };
}

const meta = {
  title: 'Library/Entries/Tracked Entries',
  id: 'patterns-library-tracked-entries',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'personal_library',
      'reading_progress',
      'collections',
      'library_operation.preview',
      'library_operation.confirm',
      'library_operation.get',
      'library_operation.outcomes',
    ],
    docs: {
      description: {
        component:
          'The real current personal Library composition in PatternStory, through the installed recorded HTTP transport. Entry presentations exercises table, grid and list through production display controls. Table rows keep the chosen fields when they reflow on narrow shelves. Grid sizes exercises small, medium and large through those same controls, with separate starting states for each size. The list keeps each supplied Book state on its own entry. The grid puts entry actions on the cover. Selection and current-owner retirement remain production behavior. Try the filters in Library → Shelf → Books and reading progress. Review these same states, including long titles, with the global phone390 and desktop1280 viewport controls. All authored outcomes are UNRUN; these illustrative inputs establish no native or visual proof.',
      },
    },
  },
  decorators: [
    (Story) => (
      <Toaster>
        <Story />
      </Toaster>
    ),
  ],
  beforeEach: ({ parameters }) => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
    const state: FixtureState = parameters.trackedEntriesFixture ?? 'recorded';
    const previous = globalThis.fetch;
    const transport = createStoryFetch(
      previous,
      createRecordedKernelFetch({
        'library-entries': illustrativeEntries(entries, state),
        'library-entries-zh-Hans': illustrativeEntries(entriesZhHans, state),
      }),
    );
    globalThis.fetch = transport;
    return () => {
      if (globalThis.fetch === transport) globalThis.fetch = previous;
      setContinueStorySize(6);
      setLibraryNavigationStoryState({});
    };
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function TrackedEntriesPattern() {
  const client = useQueryClient();
  const location = useLocation();
  const search = validateShelfSearch(location.search);
  const locale = getLocale();
  const { data } = useSuspenseQuery({
    // Match the route's read identity. A presentation change does not replace the loaded shelf.
    queryKey: ['story', 'tracked-entries', personalLibraryAddress(search, locale)],
    queryFn: () => readPersonalLibraryCurrent({ data: search }),
  });
  return (
    <div
      className="w-full min-w-0 max-w-6xl p-4"
      data-tracked-entries
      ref={(node) => {
        if (node) clients.set(node, client);
      }}
    >
      <PersonalLibraryCurrent initial={data} search={search} locale={locale} display={shelfDisplay(search)} />
    </div>
  );
}

function renderPattern(input: ShelfSearch = {}) {
  const path = shelfHref(getLocale(), { layout: 'list', size: 'm', ...input });
  return (
    <PatternStory visitor="Signed In" path={path}>
      <Suspense fallback={null}>
        <TrackedEntriesPattern />
      </Suspense>
    </PatternStory>
  );
}

function sourceEntries() {
  return getLocale() === 'zh-Hans' ? entriesZhHans.libraryEntries : entries.libraryEntries;
}

async function selectionReady(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { name: m.library_tracked_entries() });
  const select = await canvas.findByRole('button', { name: m.library_selection_start() });
  await waitFor(() => expect(select).toBeEnabled());
  return { canvas, select };
}

async function expectPresentation(canvasElement: HTMLElement, display: ShelfDisplay) {
  const canvas = within(canvasElement);
  await canvas.findByRole('button', { name: m.library_view() });
  const view = canvasElement.ownerDocument.defaultView!;
  await waitFor(() =>
    expect(canvas.getByRole('button', { name: m.library_view() })).toHaveAttribute('data-shelf-view', display.layout),
  );
  const body = within(canvasElement.querySelector('fieldset[aria-busy]')!);
  if (display.layout === 'grid') {
    const grid = canvasElement.querySelector('[data-slot="cover-grid"]')!;
    await expect(grid).toBeVisible();
    expect(grid.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(sourceEntries().length);
    const style = view.getComputedStyle(grid);
    const columns = style.gridTemplateColumns.split(' ').map(Number.parseFloat);
    const rem = Number.parseFloat(view.getComputedStyle(canvasElement.ownerDocument.documentElement).fontSize);
    const width = grid.getBoundingClientRect().width;
    const gap = Number.parseFloat(style.columnGap);
    const minimum = { s: 5.5, m: 8.5, l: 10.5 }[display.size] * rem;
    const count = width >= 28 * rem ? Math.floor((width + gap) / (minimum + gap)) : { s: 4, m: 3, l: 2 }[display.size];
    expect(columns).toHaveLength(count);
    for (const track of columns) expect(track).toBeCloseTo((width - (count - 1) * gap) / count, 1);
    expect(body.queryByRole('list')).toBeNull();
    expect(body.queryByRole('table')).toBeNull();
  } else if (display.layout === 'table') {
    await expect(body.getByRole('table')).toBeVisible();
    expect(body.getAllByRole('row')).toHaveLength(sourceEntries().length + 1);
    expect(body.queryByRole('list')).toBeNull();
  } else {
    await expect(body.getByRole('list')).toBeVisible();
    expect(body.getAllByRole('listitem')).toHaveLength(sourceEntries().length);
    expect(body.queryByRole('table')).toBeNull();
  }
}

async function expectRecordedDestinations(canvasElement: HTMLElement, display: ShelfDisplay) {
  const canvas = within(canvasElement);
  await canvas.findByRole('button', { name: m.library_view() });
  const titles = sourceEntries().map((entry) => displayLibraryTitle(entry.subject.label, getLocale()).text);
  const subjectLinks = canvas.getAllByRole('link').filter((link) => titles.includes(link.textContent ?? ''));
  expect(subjectLinks.map((link) => link.textContent)).toEqual(titles);
  const shelf = canvasElement.querySelector('fieldset[aria-busy]')!;
  await expect(shelf.querySelector('[data-cover-credit]')).toBeNull();
  for (const entry of sourceEntries()) {
    const cover = recordedCovers.get(entry.subject.id);
    if (cover) {
      await expect(shelf.querySelector(`img[src*="/media/${cover.media}/"]`)).toBeInTheDocument();
      await expect(shelf).not.toHaveTextContent(cover.credit.rightsHolder);
    }
    const title = displayLibraryTitle(entry.subject.label, getLocale()).text;
    await expect(canvas.getByRole('link', { name: title })).toHaveAttribute(
      'href',
      `${subjectHref({ id: entry.subject.id, label: title }, getLocale()).href}?open=read`,
    );
    const status = libraryStateLabel(release, entry.subject.type, entry.state, getLocale())!.text;
    expect(within(shelf).queryByRole('link', { name: status })).toBeNull();
    if (display.layout !== 'grid') {
      const state = shelf.querySelector(`[data-shelf-entry-status="${entry.state}"]`);
      await expect(state).toHaveTextContent(status);
      await expect(state).toHaveAccessibleName(expect.stringContaining(title));
    }
    await expect(canvas.getByRole('button', { name: m.library_entry_actions({ title }) })).toBeEnabled();
  }
}

export const EntryPresentations: Story = {
  name: 'Owner, entry presentations',
  render: () => renderPattern({ layout: 'table' }),
  play: async ({ canvasElement, step }) => {
    await step('Show the selected table layout and its recorded destinations', async () => {
      await expectPresentation(canvasElement, { layout: 'table', size: 'm' });
      await expectRecordedDestinations(canvasElement, { layout: 'table', size: 'm' });
    });
    await step('Production grid control retains recorded entries and destinations', async () => {
      await chooseShelfView(canvasElement, m.library_view_medium_covers());
      await expectPresentation(canvasElement, { layout: 'grid', size: 'm' });
      await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 'm' });
    });
    await step('Production list control retains recorded entries and destinations', async () => {
      await chooseShelfView(canvasElement, m.library_layout_list());
      await expectPresentation(canvasElement, { layout: 'list', size: 'm' });
      await expectRecordedDestinations(canvasElement, { layout: 'list', size: 'm' });
    });
  },
};

export const SmallEntryGrid: Story = {
  name: 'Owner, small entry grid',
  render: () => renderPattern({ layout: 'grid', size: 's' }),
  play: async ({ canvasElement }) => {
    await expectPresentation(canvasElement, { layout: 'grid', size: 's' });
    await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 's' });
  },
};

export const MediumEntryGrid: Story = {
  name: 'Owner, medium entry grid',
  render: () => renderPattern({ layout: 'grid', size: 'm' }),
  play: async ({ canvasElement }) => {
    await expectPresentation(canvasElement, { layout: 'grid', size: 'm' });
    await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 'm' });
  },
};

export const LargeEntryGrid: Story = {
  name: 'Owner, large entry grid',
  render: () => renderPattern({ layout: 'grid', size: 'l' }),
  play: async ({ canvasElement }) => {
    await expectPresentation(canvasElement, { layout: 'grid', size: 'l' });
    await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 'l' });
  },
};

export const EntryGridSizes: Story = {
  name: 'Owner, entry grid sizes',
  render: () => renderPattern({ layout: 'grid', size: 's' }),
  play: async ({ canvasElement, step }) => {
    await step('Small grid has the production small density', async () => {
      await expectPresentation(canvasElement, { layout: 'grid', size: 's' });
      await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 's' });
    });
    for (const size of ['m', 'l'] as const) {
      await step(`Production size control selects ${size}`, async () => {
        await chooseShelfView(
          canvasElement,
          size === 'm' ? m.library_view_medium_covers() : m.library_view_large_covers(),
        );
        await expectPresentation(canvasElement, { layout: 'grid', size });
        await expectRecordedDestinations(canvasElement, { layout: 'grid', size });
      });
    }
  },
};

export const ProfileStateDestinations: Story = {
  name: 'Owner, profile state destinations',
  render: () => renderPattern({ layout: 'grid' }),
  play: async ({ canvasElement }) => {
    await expectPresentation(canvasElement, { layout: 'grid', size: 'm' });
    for (const type of new Set(sourceEntries().map((entry) => entry.subject.type))) {
      const recordedStates = sourceEntries()
        .filter((entry) => entry.subject.type === type)
        .map((entry) => entry.state);
      const profileStates = libraryStateOptions(release, type, getLocale()).map((option) => option.id);
      expect([...new Set(recordedStates)].sort()).toEqual(profileStates.sort());
    }
    await expectRecordedDestinations(canvasElement, { layout: 'grid', size: 'm' });
  },
};

export const TrackedEntries: Story = {
  name: 'Owner, tracked entries',
  render: () => renderPattern(),
  play: async ({ canvasElement }) => {
    await expectRecordedDestinations(canvasElement, { layout: 'list', size: 'm' });
  },
};

export const StateFilterActive: Story = {
  name: 'Owner, state filter active',
  render: () => renderPattern({ state: filteredEntry.state }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = libraryStateLabel(release, filteredEntry.subject.type, filteredEntry.state, getLocale())!.text;
    await canvas.findByRole('heading', { name: m.library_tracked_entries_state({ status }) });
    await expect(canvas.getByRole('link', { name: m.library_clear_state() })).toHaveAttribute(
      'href',
      shelfHref(getLocale(), { layout: 'list', size: 'm' }),
    );
    for (const entry of sourceEntries()) {
      const title = displayLibraryTitle(entry.subject.label, getLocale()).text;
      if (entry.state === filteredEntry.state) await expect(canvas.getByRole('link', { name: title })).toBeVisible();
      else expect(canvas.queryByRole('link', { name: title })).toBeNull();
    }
  },
};

export const SelectionMode: Story = {
  name: 'Owner, one tracked entry selected',
  render: () => renderPattern(),
  play: async ({ canvasElement }) => {
    const { canvas, select } = await selectionReady(canvasElement);
    const first = displayLibraryTitle(sourceEntries()[0]!.subject.label, getLocale()).text;
    expect(canvas.queryByRole('checkbox', { name: first })).toBeNull();
    await userEvent.click(select);
    await userEvent.click(canvas.getByRole('checkbox', { name: first }));
    await expect(canvas.getByRole('checkbox', { name: first })).toBeChecked();
    const selection = within(canvas.getByRole('region', { name: m.library_selection_heading() }));
    await expect(selection.getByText(m.library_selection_count({ count: 1 }))).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: m.library_selection_page() })).toHaveLength(1);
    await userEvent.click(selection.getByRole('button', { name: m.library_selection_clear() }));
    expect(canvas.queryByRole('region', { name: m.library_selection_heading() })).toBeNull();
  },
};

export const LongTitles: Story = {
  name: 'Owner, long tracked titles',
  parameters: { trackedEntriesFixture: 'long-titles' },
  render: () => renderPattern(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: m.library_view() });
    for (const entry of sourceEntries()) {
      const title = Array.from({ length: 4 }, () => entry.subject.label.value).join(' — ');
      await expect(canvas.getByRole('link', { name: title })).toBeVisible();
      await expect(canvas.getByRole('button', { name: m.library_entry_actions({ title }) })).toBeEnabled();
    }
  },
};

export const SubjectUnavailable: Story = {
  name: 'Owner, tracked subject unavailable',
  parameters: { trackedEntriesFixture: 'subject-unavailable' },
  render: () => renderPattern(),
  play: async ({ canvasElement }) => {
    const { canvas, select } = await selectionReady(canvasElement);
    await canvas.findByText(m.library_subject_unavailable());
    const title = displayLibraryTitle(sourceEntries()[0]!.subject.label, getLocale()).text;
    expect(canvas.queryByRole('link', { name: title })).toBeNull();
    await userEvent.click(select);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_page() }));
    expect(canvas.queryByRole('checkbox', { name: m.library_subject_unavailable() })).toBeNull();
    const selection = within(canvas.getByRole('region', { name: m.library_selection_heading() }));
    await expect(selection.getByText(m.library_selection_count({ count: sourceEntries().length - 1 }))).toBeVisible();
  },
};

export const ViewerRetired: Story = {
  name: 'Owner selection retired after sign out',
  render: () => renderPattern(),
  play: async ({ canvasElement }) => {
    const { canvas, select } = await selectionReady(canvasElement);
    await userEvent.click(select);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_page() }));
    await expect(canvas.getByRole('region', { name: m.library_selection_heading() })).toBeVisible();
    const region = canvasElement.querySelector('[data-tracked-entries]')!;
    const client = clients.get(region)!;
    // Retire the actual session observation; no story-owned selection or authorization controls intervene.
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    await waitFor(() => {
      expect(canvas.queryByRole('region', { name: m.library_selection_heading() })).toBeNull();
      expect(canvas.queryByRole('checkbox')).toBeNull();
      for (const entry of sourceEntries()) {
        const title = displayLibraryTitle(entry.subject.label, getLocale()).text;
        expect(canvas.queryByRole('link', { name: title })).toBeNull();
      }
    });
  },
};
