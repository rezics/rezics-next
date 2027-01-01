import { pageNavigationLabels } from '@rezics/ui/page-navigation';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { taskReviewFormat, taskReviewLifetime, type TaskReview } from '@rezics/client/task-review';
import { currentList } from '../current-list';
import { chooseSelectValue } from '../../support/select-option';
import { chooseSortOption } from '../../support/sort-option';
import { chooseShelfView, libraryShortcuts, phoneLibrary } from '../navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { userEvent, within, waitFor } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { displayLibraryTitle } from '../../../library/title';
import { PageStory, exposureStory, libraryEntriesReady, libraryHeadingReady, pageReady, pagePaths } from '../../page';
import entries from '../../../kernel/recorded/library-entries.json';
import { reviewBooks } from '../../../kernel/fixtures/collection-showcase';
import progress from '../../../kernel/recorded/library-progress-session.json';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import {
  setLibraryEntriesStoryMode,
  setLibraryTypesStoryState,
  setLibraryMemberStoryState,
} from '../../../kernel/fake/library-entries-story';
import { pickText } from '@rezics/composition';
import { displayTypeLabel, type Release } from '../../../subject/definitions';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { libraryAnyStateLabel, libraryStateLabel } from '../../../library/profiles';
import {
  chapterReaderId,
  prepareLibraryChapter,
  prepareReadingShelf,
  recoverLibraryChapters,
} from '../../../kernel/fake/library-checkpoint-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { mixedShelfCollections, setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { largeShelfCount, memberShelfFixture, shelfVolumeTitle } from '../../../kernel/fake/library-member-fixture';
import { PERSONAL_SHELF_PAGE_LIMIT } from '../../../library/shelf/entries-read';

const meta = {
  title: 'Library/Shelf/Books and reading progress',
  id: 'pages-library-entries',
  parameters: { layout: 'fullscreen' },
  beforeEach: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none' });
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function filteredEntriesPath(title: string): string {
  const row = entries.libraryEntries.find(
    (entry) => displayLibraryTitle(entry.subject.label, getLocale()).text === title,
  );
  if (!row) throw new Error(`No recorded entry exists for ${title}.`);
  return `${pagePaths['library-entries']}?state=${encodeURIComponent(row.state)}&layout=list`;
}
const ownerParameters = {
  admitted: [
    'personal_library',
    'reading_progress',
    'collections',
    'library_label.list',
    'library_label.assign',
    'library_operation.preview',
    'library_operation.confirm',
  ],
};
const statusAccess = [...ownerParameters.admitted, 'library_operation.get', 'library_operation.outcomes'];
function prepareMixedShelf() {
  const requests = prepareStoryServerRequests();
  const shelfCollections = mixedShelfCollections(getLocale());
  memberShelfFixture.select('populated', shelfCollections.length);
  setLibraryNavigationStoryState({ shelfCollections });
  const chapter = prepareLibraryChapter();
  return () => {
    chapter();
    requests();
    memberShelfFixture.select(null);
    setLibraryNavigationStoryState({});
  };
}

export const MixedShelf: Story = {
  name: 'My library',
  parameters: { admitted: [...statusAccess, 'library_continue.list'] },
  beforeEach: () => {
    setContinueStorySize(3, { illustratedShelf: true });
    return () => setContinueStorySize(6);
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareMixedShelf}
    />
  ),
};

export const PrivateAgentReview: Story = {
  ...MixedShelf,
  name: 'Compare two books with the same title in a private task',
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_shelf_organize() }));
    const title = m.library_task_review_title();
    await userEvent.click(await body.findByRole('button', { name: title }));
    const dialog = within(await body.findByRole('dialog', { name: title }));
    const input = await dialog.findByLabelText(m.library_task_review_file());
    const createdAt = Date.now();
    const id = (n: number) => 'daab41ea-f562-42cc-812a-' + String(n).padStart(12, '0');
    const titles = [
      'The River Atlas',
      'A Letter from the Northern Observatory',
      'The River Atlas',
      null,
      '夜の庭に残されたガラスの靴',
      'Field Notes · A Pocket Guide to Coastal Birds',
    ];
    const file: TaskReview = {
      format: taskReviewFormat,
      exportId: id(100),
      taskId: id(101),
      accountId: chapterReaderId,
      createdAt,
      expiresAt: createdAt + taskReviewLifetime,
      version: 3,
      scope: { kind: 'shelf' },
      state: 'running',
      processed: 0,
      selected: 0,
      pages: 0,
      unavailable: 0,
      uncertainLinks: 0,
      gaps: 0,
      stale: false,
      pending: null,
      page: {
        kind: 'preview',
        previewId: id(102),
        end: false,
        gap: false,
        editable: true,
        proposed: [1, 3],
        reasons: [
          { position: 1, text: 'The title matches the river maps you asked about.' },
          { position: 3, text: 'The same title appears twice. Compare the two Subjects before choosing.' },
        ],
        items: titles.map((title, index) => ({
          kind: 'shelf' as const,
          title,
          subjectId: id(index + 1),
          revision: index + 2,
          incarnationId: id(300 + index),
          available: title !== null,
        })),
      },
    };
    await userEvent.upload(input, new File([JSON.stringify(file)], 'review.json', { type: 'application/json' }));
    await dialog.findByRole('heading', { name: m.library_task_review_shelf() });
  },
};

export const ShelfRecord: Story = {
  ...MixedShelf,
  name: 'Switch books in the current list',
  play: async (context) => {
    await libraryEntriesReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const opener = await canvas.findByRole('button', {
      name: m.library_entry_reading_open_named({ position: 2, title: 'I Am a Cat' }),
    });
    await enterLinkOrButton(opener);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'I Am a Cat' })).toHaveFocus());
    const source = within(await libraryShortcuts(canvasElement, m.library_nav_tracked_entries()));
    const current = await source.findByRole('button', { name: 'I Am a Cat' });
    await expect(current).toHaveAttribute('aria-current', 'true');
    await enterLinkOrButton(await source.findByRole('button', { name: 'Kokoro' }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Kokoro' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
    await enterLinkOrButton(
      await canvas.findByRole('button', {
        name: m.library_entry_reading_open_named({ position: 1, title: 'Kokoro' }),
      }),
    );
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Kokoro' })).toHaveFocus());
  },
};

export const MemberOccurrence: Story = {
  ...MixedShelf,
  name: 'Inspect a repeated book, return to its placement and continue',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await libraryEntriesReady(context);
    const { canvasElement } = context;
    const title = 'Harbour book club';
    const shortcuts = () => libraryShortcuts(canvasElement, m.library_nav_tracked_entries());
    let rail = within(await shortcuts());
    await enterLinkOrButton(await rail.findByRole('button', { name: m.library_workspace_expand({ title }) }));
    const atlasTitle = pickText(reviewBooks[0]!.labels, getLocale()).text;
    const atlasLinks = { name: (name: string) => name.includes(atlasTitle) };
    const atlas = await rail.findAllByRole('link', atlasLinks);
    await expect(atlas).toHaveLength(2);
    const second = atlas[1]!;
    const href = second.getAttribute('href');
    await expect(href).toMatch(/#find-member-/);
    await expect(href).not.toEqual(atlas[0]!.getAttribute('href'));
    await enterLinkOrButton(second);
    const view = within(canvasElement);
    await expect(await view.findByText(/Read the final chapter again after the screening/)).toBeVisible();
    await expect(view.getByRole('link', { name: m.library_workspace_see_all() })).toHaveAttribute('href', href);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.queryByRole('button', { name: m.library_workspace_return({ title }) })).toBeNull());
    if (phoneLibrary()) rail = within(await shortcuts());
    else await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toHaveAttribute('href', href));
    await enterLinkOrButton(await rail.findByRole('button', { name: m.library_window_number({ page: 2 }) }));
    const next = await rail.findByRole('link', { name: pickText(reviewBooks[6]!.labels, getLocale()).text });
    await expect(next).toHaveFocus();
    await expect(next.getAttribute('href')).toMatch(/\?cursor=[^#]+#find-member-/);
    await expect(rail.queryAllByRole('link', atlasLinks)).toHaveLength(0);

    const destination = { name: (name: string) => name.startsWith(title) };
    await enterLinkOrButton(rail.getByRole('link', destination));
    await view.findByRole('heading', { level: 1, name: title });
    canvasElement.ownerDocument.defaultView!.history.back();
    await libraryEntriesReady(context);
    const opener = phoneLibrary()
      ? view.getByRole('button', { name: `${m.library_nav_tracked_entries()} ${m.library_nav_selector()}` })
      : within(await shortcuts()).getByRole('link', destination);
    await waitFor(() => expect(opener).toHaveFocus());
  },
};

export const SignedIn: Story = {
  name: 'Saved chapter on the shelf',
  parameters: ownerParameters,
  beforeEach: () => memberShelf('populated'),
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    const saved = await canvas.findByRole('region', { name: m.library_hosted_title() });
    await expect(await within(saved).findByRole('link')).toHaveAttribute('hreflang', 'fr');
    await expect(await canvas.findByRole('button', { name: m.library_selection_start() })).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.library_selection_page() })).toBeNull();
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-entries']}
      accountId={chapterReaderId}
      prepareFixture={prepareLibraryChapter}
    />
  ),
};
function prepareChapterOutage() {
  return prepareLibraryChapter(true);
}

export const ChapterUnavailable: Story = {
  name: 'Saved chapters unavailable',
  parameters: ownerParameters,
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareChapterOutage}
    />
  ),
};

export const ChapterRetry: Story = {
  ...ChapterUnavailable,
  name: 'Recover chapters with the shelf still in selection mode',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    const retry = await canvas.findByRole('button', { name: m.library_hosted_retry() });
    recoverLibraryChapters();
    await enterLinkOrButton(retry);
    const region = await canvas.findByRole('region', { name: m.library_hosted_title() });
    await expect(await within(region).findByRole('link')).toHaveAttribute('hreflang', 'fr');
    await expect(canvas.getByRole('button', { name: m.library_selection_page() })).toBeVisible();
  },
};

export const ExposureOpen: Story = exposureStory(pagePaths['library-entries']);
export const ExposureClosed: Story = exposureStory(pagePaths['library-entries'], true);

export const FilteredEmpty: Story = {
  name: 'Clear a filter to find three books',
  beforeEach: () => memberShelf('sparse'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?state=planned&layout=list&size=l"
    />
  ),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    const clear = await main.findByRole('link', { name: m.library_clear_state() });
    expect(main.queryByText(m.library_empty_title())).toBeNull();
    await expect(clear.closest('[data-slot="empty-state"]')).toBeVisible();
    await expect(clear).toHaveAttribute('href', `/${getLocale()}/library?layout=list&size=l`);
    await expect(main.getAllByRole('link', { name: m.library_clear_state() })).toHaveLength(1);
  },
};

export const StateFilterCleared: Story = {
  ...FilteredEmpty,
  name: 'Clearing an empty filter restores the shelf and list layout',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const status = libraryAnyStateLabel(definitions.release as unknown as Release, 'planned', getLocale())!.text;
    await canvas.findByRole('heading', { name: m.library_tracked_entries_state({ status }) });
    const clear = await canvas.findByRole('link', { name: m.library_clear_state() });
    await expect(clear).toHaveAttribute('href', `/${getLocale()}/library?layout=list&size=l`);
    await expect(context.canvasElement.querySelector('[data-shelf-state-filter]')).toHaveTextContent(status);
    await enterLinkOrButton(clear);
    await waitFor(() => expect(mountedShelfRows(context.canvasElement)).toHaveLength(3));
    await expect(await canvas.findByRole('heading', { name: m.library_tracked_entries() })).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.library_clear_state() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.library_view() })).toHaveAttribute('data-shelf-view', 'list');
  },
};

async function removeFromShelf(
  context: { canvasElement: HTMLElement },
  title = displayLibraryTitle(entries.libraryEntries[0]!.subject.label, getLocale()).text,
) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const actions = await canvas.findByRole('button', { name: m.library_entry_actions({ title }) });
  await waitFor(() => expect(actions).toBeEnabled());
  await userEvent.click(actions);
  const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
  await userEvent.click(
    await within(document.body).findByRole(sheet ? 'button' : 'menuitem', {
      name: m.library_remove_from_library(),
    }),
  );
  await userEvent.click(await within(document.body).findByRole('button', { name: m.library_remove_submit() }));
  await expect(await within(document.body).findByRole('button', { name: m.editor_undo() })).toBeVisible();
  await waitFor(() => expect(canvas.queryByRole('button', { name: m.library_entry_actions({ title }) })).toBeNull());
  window.scrollTo({ top: 0, behavior: 'instant' });
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function removalStory(title: string, refusal: 'occupied' | 'stale' | 'expired') {
  return async (context: { canvasElement: HTMLElement }) => {
    await removeFromShelf(context, title);
    const canvas = within(context.canvasElement);
    await userEvent.click(await within(document.body).findByRole('button', { name: m.editor_undo() }));
    await expect(await canvas.findByText(m[`library_restore_${refusal}`]())).toBeVisible();
    if (refusal === 'occupied') await canvas.findByText('I Am a Cat');
  };
}

export const UndoAfterShelfRemoval: Story = {
  tags: ['!dev'],
  name: 'Owner, entry removed',
  play: (context) => removeFromShelf(context),
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-entries']} />,
};

export const RestoreOccupied: Story = {
  tags: ['!dev'],
  name: 'Restore blocked by existing entry',
  play: removalStory('I Am a Cat', 'occupied'),
  render: () => <PageStory visitor="Signed In" path={filteredEntriesPath('I Am a Cat')} />,
};

export const RestoreStale: Story = {
  tags: ['!dev'],
  name: 'Restore blocked by changed entry',
  play: removalStory('The Tale of Genji', 'stale'),
  render: () => <PageStory visitor="Signed In" path={filteredEntriesPath('The Tale of Genji')} />,
};

export const RestoreExpired: Story = {
  tags: ['!dev'],
  name: 'Restore window expired',
  play: removalStory('Norwegian Wood', 'expired'),
  render: () => <PageStory visitor="Signed In" path={filteredEntriesPath('Norwegian Wood')} />,
};

export const UndoRestored: Story = {
  tags: ['!dev'],
  name: 'Owner, entry restored',
  play: async (context) => {
    await removeFromShelf(context);
    await userEvent.click(await within(document.body).findByRole('button', { name: m.editor_undo() }));
    await expect(await within(context.canvasElement).findByRole('link', { name: 'Kokoro' })).toBeVisible();
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-entries']} />,
};

export const SelectedLoadedPage: Story = {
  name: 'Select the current page',
  parameters: {
    admitted: ['personal_library', 'reading_progress', 'library_operation.preview', 'library_operation.confirm'],
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-entries']} />,
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    const select = await canvas.findByRole('button', { name: m.library_selection_page() });
    await waitFor(() => expect(select).toBeEnabled());
    await userEvent.click(select);
    await expect(await canvas.findByRole('region', { name: m.library_selection_heading() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_selection_clear() })).toBeEnabled();
  },
};

const shelf = currentList('personal-library-current');

export const SelectionRefused: Story = {
  ...SelectedLoadedPage,
  tags: ['!dev', 'interaction'],
  name: 'Interaction · deny a new read while the loaded page is selected',
  beforeEach: () => {
    memberShelf('populated');
    return () => setLibraryEntriesStoryMode('recorded');
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-entries']}
      prepareFixture={prepareLibraryChapter}
      accountId={chapterReaderId}
      onReady={shelf.onReady}
    />
  ),
  play: async (context) => {
    await SelectedLoadedPage.play!(context);
    const { canvas, canvasElement } = context;
    const selection = canvas.getByRole('region', { name: m.library_selection_heading() });
    const list = canvasElement.querySelector('[data-personal-library-shelf-focus]')!;
    await expect(list).toHaveTextContent(
      displayLibraryTitle(entries.libraryEntries[0]!.subject.label, getLocale()).text,
    );
    setLibraryMemberStoryState('denied');
    await shelf.reread();
    await expect(await canvas.findByText(m.library_sort_denied())).toBeVisible();
    await expect(selection).not.toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: m.library_selection_heading() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_selection_clear() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_selection_start() })).toBeNull();
    await expect(mountedShelfRows(canvasElement)).toHaveLength(0);
    const chapters = canvas.getByRole('region', { name: m.library_hosted_title() });
    await expect(await within(chapters).findByRole('link')).toHaveAttribute('hreflang', 'fr');
  },
};

export const ChosenColumns: Story = {
  name: 'Choose table columns',
  render: () => (
    <PageStory visitor="Signed In" path={`${pagePaths['library-entries']}?layout=table&columns=title,status`} />
  ),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const title = displayLibraryTitle(entries.libraryEntries[0]!.subject.label, getLocale()).text;
    await expect(await canvas.findByRole('link', { name: title })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_view() })).toHaveAttribute('data-shelf-view', 'table');
    await expect(canvas.getByRole('columnheader', { name: m.library_column_status() })).toBeInTheDocument();
    await expect(canvas.queryByRole('columnheader', { name: m.library_sort_activity() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.library_entry_actions({ title }) })).toBeEnabled();
  },
};

export const SelectedLabelChoice: Story = {
  name: 'Review a label for selected entries',
  beforeEach: () => memberShelf('populated'),
  parameters: {
    admitted: ['personal_library', 'reading_progress', 'collections', 'library_label.list', 'library_label.assign'],
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-entries']} />,
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    const select = await canvas.findByRole('button', { name: m.library_selection_page() });
    await waitFor(() => expect(select).toBeEnabled());
    await userEvent.click(select);
    const more = canvas.queryByRole('button', { name: m.library_selection_more() });
    if (more) await userEvent.click(more);
    const page = within(document.body);
    await userEvent.click(await page.findByRole('button', { name: m.library_selected_labels_open() }));
    const dialog = within(await page.findByRole('dialog', { name: m.library_selected_labels_open() }));
    await userEvent.type(dialog.getByRole('textbox', { name: m.library_selected_labels_search() }), 'Read');
    await userEvent.click(await dialog.findByRole('radio', { name: 'Reading list' }));
    await userEvent.click(dialog.getByRole('button', { name: m.library_selection_review() }));
    await expect(await dialog.findByRole('button', { name: m.library_selected_labels_apply() })).toBeEnabled();
  },
};

function movieLabel() {
  return displayTypeLabel(pickText(definitions.release.types['schema:Movie'].labels, getLocale()).text, getLocale());
}

export const TypeSelected: Story = {
  name: 'Filter to movies',
  beforeEach: () => setLibraryEntriesStoryMode('type-filter'),
  render: () => <PageStory visitor="Signed In" path={`${pagePaths['library-entries']}?layout=list&size=l`} />,
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const action = await canvas.findByRole('button', { name: m.library_type_action({ type: m.library_types_all() }) });
    await waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    const dialog = within(await within(document.body).findByRole('dialog', { name: m.library_types_heading() }));
    await userEvent.click(
      await dialog.findByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.library_types_heading()].join(' · '),
      }),
    );
    await userEvent.click(await dialog.findByRole('link', { name: movieLabel() }));
    await expect(
      await canvas.findByRole('button', { name: m.library_type_action({ type: movieLabel() }) }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_type_clear() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library?layout=list&size=l`,
    );
  },
};

export const TypeNoMatch: Story = {
  name: 'No movies on the shelf',
  beforeEach: () => setLibraryEntriesStoryMode('type-empty'),
  render: () => (
    <PageStory visitor="Signed In" path={`${pagePaths['library-entries']}?type=schema%3AMovie&layout=list&size=l`} />
  ),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const title = await canvas.findByRole('heading', { name: m.library_type_empty_title({ type: movieLabel() }) });
    const recovery = within(title.closest('[data-slot="empty-state"]') as HTMLElement);
    expect(canvas.queryByText(m.library_empty_title())).toBeNull();
    await expect(recovery.getByRole('link', { name: m.library_type_clear() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library?layout=list&size=l`,
    );
    await expect(canvas.getAllByRole('link', { name: m.library_type_clear() })).toHaveLength(1);
  },
};

export const TypePickerUnavailable: Story = {
  name: 'Keep the shelf when types fail to load',
  beforeEach: () => {
    setLibraryEntriesStoryMode('type-filter');
    setLibraryTypesStoryState('unavailable');
  },
  render: () => (
    <PageStory visitor="Signed In" path={`${pagePaths['library-entries']}?type=schema%3AMovie&layout=list&size=l`} />
  ),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const action = await canvas.findByRole('button', { name: m.library_type_action({ type: movieLabel() }) });
    await waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    const dialog = within(await within(document.body).findByRole('dialog', { name: m.library_types_heading() }));
    await expect(await dialog.findByText(m.library_types_unavailable())).toBeVisible();
    await expect(dialog.getByRole('button', { name: m.library_types_retry() })).toBeEnabled();
    expect(canvas.queryAllByRole('listitem').length).toBeGreaterThan(0);
  },
};

/** Main review states use the actual route and remain available for ordinary manual navigation. */
function memberShelf(state: Parameters<typeof setLibraryMemberStoryState>[0]) {
  setLibraryMemberStoryState(state);
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
}

function prepareProgressShelf() {
  memberShelf('populated');
  setLibraryProgressStoryMode('owner-discovery');
  return () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({});
    setLibraryProgressStoryMode('recorded');
  };
}

async function enterLinkOrButton(control: HTMLElement) {
  control.focus();
  await expect(control).toHaveFocus();
  await userEvent.keyboard('{Enter}');
}

async function librarySections(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('navigation', { name: m.library_workspace_sections() }));
}

export const OwnerProgressRoundTrip: Story = {
  name: 'Open a reading record and return',
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareProgressShelf}
    />
  ),
  play: async (context) => {
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const libraryHref = `/${getLocale()}/library`;
    const indexHref = `${libraryHref}/progress`;
    const session = progress.progressSession;
    await libraryEntriesReady(context);
    const destinations = await librarySections(canvasElement);
    const progressLink = destinations.getByRole('link', { name: m.library_workspace_activity() });
    await expect(progressLink).toHaveAttribute('href', indexHref);
    const links = destinations.getAllByRole('link');
    links[0]!.focus();
    for (const link of links) {
      if (link === progressLink) break;
      await userEvent.tab();
    }
    await expect(progressLink).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await canvas.findByRole('heading', { level: 1, name: m.library_progress_heading() });
    const record = await canvas.findByRole('link', { name: session.subject.label });
    await expect(record).toHaveAttribute('href', `${indexHref}/${session.id}`);
    await enterLinkOrButton(record);
    const changes = await canvas.findByRole('region', { name: m.library_progress_changes() });
    await expect(within(changes).getByText(session.locator)).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.library_progress_return_to_progress() });
    await expect(back).toHaveAttribute('href', indexHref);

    canvasElement.ownerDocument.defaultView!.history.back();
    const browserReturn = await waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>(`[data-progress-session-id="${session.id}"]`);
      if (!row) throw new Error('The exact progress row has not returned');
      return within(row).getByRole('link', { name: session.subject.label });
    });
    await expect(browserReturn).toHaveAttribute('href', `${indexHref}/${session.id}`);
    await waitFor(() => expect(browserReturn.closest('[data-progress-session-id]')).toHaveFocus());

    await enterLinkOrButton(browserReturn);
    await enterLinkOrButton(await canvas.findByRole('link', { name: m.library_progress_return_to_progress() }));
    const restored = await canvas.findByRole('link', { name: session.subject.label });
    await expect(restored).toHaveAttribute('href', `${indexHref}/${session.id}`);
    await waitFor(() => expect(restored.closest('[data-progress-session-id]')).toHaveFocus());
    const library = (await librarySections(canvasElement)).getByRole('link', { name: m.library_workspace_shelf() });
    await expect(library).toHaveAttribute('href', libraryHref);
    await enterLinkOrButton(library);
    await libraryEntriesReady(context);
  },
};

export const OwnerProgressWithheld: Story = {
  name: 'Reading progress withheld',
  parameters: { admitted: ['personal_library', 'collections'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareProgressShelf}
    />
  ),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const destinations = await librarySections(context.canvasElement);
    await expect(destinations.getByRole('link', { name: m.library_workspace_shelf(), current: 'page' })).toBeVisible();
    await expect(destinations.getByRole('link', { name: m.library_workspace_activity() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/logs`,
    );
    await expect(
      context.canvasElement.ownerDocument.querySelector(`a[href="/${getLocale()}/library/progress"]`),
    ).toBeNull();
  },
};

function mountedShelfRows(canvasElement: HTMLElement) {
  return canvasElement.querySelectorAll('[data-personal-library-shelf-focus] :is(tbody > tr, [data-slot="list-row"])');
}

export const StateSelector: Story = {
  name: 'Filter a movie shelf by keyboard and return to the same view',
  tags: ['!dev', 'interaction'],
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/library?type=schema%3AMovie&orderBy=createdAt&direction=asc&layout=list&size=l"
    />
  ),
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const movie = await main.findByRole('link', { name: 'The Last Tram' });
    const allStates = `${m.library_shelf_address_state()} ${m.library_state_all()}`;
    const trigger = await main.findByRole('button', { name: allStates });
    await enterLinkOrButton(trigger);
    const menu = await within(document.body).findByRole('navigation', { name: m.library_shelf_address_state() });
    await expect(menu.querySelectorAll('a')).toHaveLength(6);
    await expect(menu.querySelector('[aria-current="page"]')).toHaveTextContent(m.library_state_all());
    const planned = menu.querySelector<HTMLAnchorElement>('a[href*="state=planned"]')!;
    await expect(planned).toHaveTextContent(
      libraryStateLabel(definitions.release as unknown as Release, 'schema:Movie', 'planned', getLocale())!.text,
    );
    await expect(planned).toHaveAttribute(
      'href',
      `/${getLocale()}/library?type=schema%3AMovie&state=planned&orderBy=createdAt&direction=asc&layout=list&size=l`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(movie).toBeVisible();
    await enterLinkOrButton(trigger);
    const reopened = await within(document.body).findByRole('navigation', { name: m.library_shelf_address_state() });
    await enterLinkOrButton(reopened.querySelector<HTMLAnchorElement>('a[href*="state=planned"]')!);
    const clear = await main.findByRole('link', { name: m.library_clear_state() });
    await expect(clear).toHaveAttribute(
      'href',
      `/${getLocale()}/library?type=schema%3AMovie&orderBy=createdAt&direction=asc&layout=list&size=l`,
    );
    await expect(await main.findByRole('link', { name: 'The Last Tram' })).toBeVisible();
    canvasElement.ownerDocument.defaultView!.history.back();
    await expect(await main.findByRole('button', { name: allStates })).toBeVisible();
    await waitFor(() => expect(main.queryByRole('link', { name: m.library_clear_state() })).toBeNull());
    await expect(await main.findByRole('link', { name: 'The Last Tram' })).toBeVisible();
  },
};

export const MemberSparse: Story = {
  name: 'Three entries',
  beforeEach: () => memberShelf('sparse'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=table" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = displayLibraryTitle(entries.libraryEntries[0]!.subject.label, getLocale()).text;
    await expect(await canvas.findByRole('link', { name: first })).toBeVisible();
    await waitFor(() => expect(mountedShelfRows(canvasElement)).toHaveLength(3));
    await expect(canvas.queryByRole('navigation', { name: m.rwshelfspot_page_links() })).toBeNull();
  },
};

export const WithheldFirstPage: Story = {
  parameters: ownerParameters,
  name: 'Open the first visible shelf page',
  beforeEach: () => memberShelf('withheld-first'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=table" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const top = within(await canvas.findByRole('navigation', { name: m.library_tracked_entries() }));
    await expect(top.getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible();
    await expect(mountedShelfRows(canvasElement)).toHaveLength(PERSONAL_SHELF_PAGE_LIMIT);
    await expect(top.getByRole('link', { name: m.library_window_number({ page: 1 }) })).toHaveAttribute(
      'href',
      expect.not.stringContaining('page='),
    );
  },
};

export const MemberLarge: Story = {
  parameters: ownerParameters,
  name: 'Browse a large shelf',
  beforeEach: () => memberShelf('large'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=table" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: shelfVolumeTitle(1) })).toBeVisible();
    await expect(mountedShelfRows(canvasElement)).toHaveLength(PERSONAL_SHELF_PAGE_LIMIT);
    await expect(canvas.queryByRole('link', { name: shelfVolumeTitle(15) })).toBeNull();
    const pages = within(canvas.getByRole('navigation', { name: m.library_tracked_entries() }));
    await expect(pages.getByRole('button', { name: pageNavigationLabels(getLocale()).jump })).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: pageNavigationLabels(getLocale()).jump })).toBeNull();
    const table = canvas.getByRole('table');
    const activityDate = table.querySelector('[data-shelf-column="lastActivity"] time')!;
    const dateText = canvasElement.ownerDocument.createRange();
    dateText.selectNodeContents(activityDate);
    await expect(dateText.getClientRects()).toHaveLength(1);
    // A shorter date used to let Details squeeze onto a different line from its menu.
    await waitFor(() =>
      expect(table.querySelectorAll('[data-shelf-actions] [data-received-entry-reading-trigger]')).toHaveLength(
        PERSONAL_SHELF_PAGE_LIMIT,
      ),
    );
    const actions = table.querySelectorAll<HTMLElement>('[data-shelf-actions]');
    for (const cell of actions) {
      const buttons = within(cell).getAllByRole('button');
      const details = buttons[0]!.getBoundingClientRect();
      const menu = buttons[1]!.getBoundingClientRect();
      await expect(details.left).toBeGreaterThanOrEqual(cell.getBoundingClientRect().left);
      await expect(details.bottom).toBeGreaterThan(menu.top);
      await expect(details.right).toBeLessThanOrEqual(menu.left);
    }
  },
};

export const StatusFileShelf: Story = {
  name: 'Open a private status proposal across shelf pages',
  parameters: { admitted: statusAccess },
  beforeEach: () => memberShelf('large'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?layout=list"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

export const StatusFileInterrupted: Story = {
  name: 'Check a lost status confirmation from an empty shelf filter',
  parameters: { admitted: statusAccess },
  beforeEach: () => {
    memberShelf('sparse');
    memberShelfFixture.loseStatusConfirmationReply();
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?state=planned&layout=list"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
};

export const StatusFileReview: Story = {
  ...StatusFileShelf,
  name: 'Change two proposed entries and keep the shelf selection',
  tags: ['!dev'],
  play: async (context) => {
    await libraryEntriesReady(context);
    const canvas = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);
    const otherPage = shelfVolumeTitle(19);
    await expect(canvas.queryByRole('link', { name: otherPage })).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Kokoro' }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_shelf_organize() }));
    const name = m.ai_handoff_status_file();
    await userEvent.click(await body.findByRole('button', { name }));
    const dialog = within(await body.findByRole('dialog', { name }));
    const proposal = {
      format: 'rezics.shelf-status/1',
      accountId: chapterReaderId,
      state: 'planned',
      targets: [otherPage, 'I Am a Cat', 'The Tale of Genji'].map(memberShelfFixture.statusTarget),
    };
    await userEvent.upload(
      await dialog.findByLabelText(m.ai_handoff_status_file_label()),
      new File([JSON.stringify(proposal)], 'private.json', { type: 'application/json' }),
    );
    await userEvent.click(await dialog.findByRole('checkbox', { name: m.ai_handoff_status_keep({ number: 3 }) }));
    await userEvent.click(dialog.getByRole('button', { name: m.ai_handoff_status_preview() }));
    const region = await canvas.findByRole('region', { name: m.library_bulk_status_journey() });
    const review = within(region);
    const confirm = await review.findByRole('button', { name: m.library_bulk_status_confirm() });
    await expect(region).toHaveTextContent(m.ai_handoff_status_effect({ publicCount: 1, privateCount: 1 }));
    await expect(region).toHaveTextContent(otherPage);
    await expect(region).not.toHaveTextContent('Kokoro');
    await expect(region).not.toHaveTextContent('The Tale of Genji');
    await userEvent.click(confirm);
    await expect(await review.findByText(m.library_selection_results())).toBeVisible();
    await expect(region).toHaveTextContent(otherPage);
    await expect(region).toHaveTextContent('I Am a Cat');
    await expect(await canvas.findByRole('checkbox', { name: 'Kokoro' })).toBeChecked();
  },
};

async function jumpToShelfPage(canvasElement: HTMLElement, page: number) {
  const top = within(within(canvasElement).getByRole('navigation', { name: m.library_tracked_entries() }));
  const jump = top.getByRole('button', { name: pageNavigationLabels(getLocale()).jump });
  await waitFor(() => expect(jump).toBeEnabled());
  await enterLinkOrButton(jump);
  const dialog = within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: pageNavigationLabels(getLocale()).jump,
    }),
  );
  await waitFor(() => expect(dialog.getByRole('textbox')).toHaveFocus());
  await userEvent.keyboard(String(page) + '{Enter}');
}

export const MemberLargePaging: Story = {
  ...MemberLarge,
  name: 'Owner, large shelf paging',
  tags: ['!dev'],
  play: async (context) => {
    await MemberLarge.play!(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await jumpToShelfPage(canvasElement, 20);
    await expect(await canvas.findByRole('link', { name: shelfVolumeTitle(373) })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: shelfVolumeTitle(1) })).toBeNull();
    await expect(mountedShelfRows(canvasElement)).toHaveLength(PERSONAL_SHELF_PAGE_LIMIT);
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.library_tracked_entries() })).toHaveFocus());
    const footer = canvas.getByRole('navigation', { name: m.rwshelfspot_page_links() });
    const pages = Math.ceil(largeShelfCount / PERSONAL_SHELF_PAGE_LIMIT);
    const gaps = within(footer).getAllByRole('button', { name: pageNavigationLabels(getLocale()).jump });
    await expect(gaps).toHaveLength(2);
    const body = within(canvasElement.ownerDocument.body);
    for (const gap of gaps) {
      await enterLinkOrButton(gap);
      const dialog = within(await body.findByRole('dialog', { name: pageNavigationLabels(getLocale()).jump }));
      const target = dialog.getByRole('textbox', { name: pageNavigationLabels(getLocale()).jump });
      await waitFor(() => expect(target).toHaveFocus());
      await userEvent.keyboard(String(pages + 1) + '{Enter}');
      await expect(target).toHaveFocus();
      await expect(dialog.getByRole('alert')).toHaveTextContent(String(pages));
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(gap).toHaveFocus());
      await waitFor(() =>
        expect(body.queryByRole('textbox', { name: pageNavigationLabels(getLocale()).jump })).toBeNull(),
      );
    }
    await expect(footer.querySelectorAll('[aria-current=page]')).toHaveLength(1);
    await expect(within(footer).queryByRole('link', { name: m.library_window_number({ page: 20 }) })).toBeNull();
    const first = within(footer).getByRole('link', { name: m.library_window_number({ page: 1 }) });
    first.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: shelfVolumeTitle(1) })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: shelfVolumeTitle(15) })).toBeNull();
  },
};

export const MemberLargeFinalPage: Story = {
  name: 'Owner, large shelf final page',
  tags: ['!dev'],
  beforeEach: () => memberShelf('large'),
  render: () => {
    const page = Math.ceil(largeShelfCount / PERSONAL_SHELF_PAGE_LIMIT);
    return <PageStory visitor="Signed In" credentialMode="session" path={`/library?layout=table&page=${page}`} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: shelfVolumeTitle(620) })).toBeVisible();
    await expect(mountedShelfRows(canvasElement)).toHaveLength(largeShelfCount % PERSONAL_SHELF_PAGE_LIMIT);
    const footer = canvas.getByRole('navigation', { name: m.rwshelfspot_page_links() });
    await expect(footer.querySelector('a[rel=next]')).toBeNull();
  },
};

export const MemberInvalidatedPage: Story = {
  name: 'Saved page no longer available',
  beforeEach: () => memberShelf('large'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?layout=list&page=33&orderBy=lastActivity&direction=desc"
    />
  ),
};

export const MemberExtended: Story = {
  name: 'Beyond the numbered pages',
  beforeEach: () => memberShelf('extended'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?layout=list&page=205&orderBy=lastActivity&direction=desc"
    />
  ),
};

export const MemberTitlePages: Story = {
  name: 'Find matching titles across pages',
  beforeEach: () => memberShelf('large'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?layout=grid&orderBy=title&direction=asc&titleContains=Water"
    />
  ),
};
export const MemberTitleMatching: Story = {
  ...MemberTitlePages,
  name: 'Owner, change how a shelf title matches',
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const searchName = (mode: string) => m.library_title_scope() + ' · ' + mode;
    const field = await canvas.findByRole('searchbox', { name: searchName(m.library_title_contains()) });
    await userEvent.click(field);
    const mode = await canvas.findByRole('combobox', { name: m.library_title_mode() });
    // The mode popup lives outside the header form. Choosing a row must keep the draft open.
    await chooseSelectValue(mode, 'titlePrefix');
    await expect(field).toHaveValue('Water');
    await expect(field).toHaveAccessibleName(searchName(m.library_title_prefix()));
    await userEvent.click(mode);
    await within(canvasElement.ownerDocument.body).findByRole('option', { name: m.library_title_prefix() });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(mode).toHaveFocus());
    await userEvent.clear(field);
    await userEvent.type(field, 'unsubmitted');
    await userEvent.click(canvas.getByRole('heading', { name: m.library_tracked_entries() }));
    await waitFor(() => expect(canvas.queryByRole('combobox', { name: m.library_title_mode() })).toBeNull());
    await expect(field).toHaveValue('Water');
    await expect(field).toHaveAccessibleName(searchName(m.library_title_contains()));
  },
};

export const MemberFiltered: Story = {
  name: 'Filter by status and type',
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library?state=planned&type=schema%3ABook&layout=list&size=l"
    />
  ),
};

export const MemberSelected: Story = {
  name: 'Keep selection across layouts',
  parameters: {
    admitted: [
      'personal_library',
      'reading_progress',
      'library_operation.preview',
      'library_operation.confirm',
      'library_entry.put',
      'library_entry_annotation_correction.create',
      'library_entry_annotation_correction.confirm_item',
      'library_entry_annotation_correction.read',
      'library_entry_annotation_correction.cancel',
    ],
  },
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=list" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    const launcher = await canvas.findByRole('button', { name: m.library_selection_page() });
    await waitFor(() => expect(launcher).toBeEnabled());
    launcher.focus();
    await userEvent.keyboard('{Enter}');
    await expect(launcher).toHaveFocus();
    await expect(launcher).toHaveAccessibleName(m.library_selection_page_selected());
    await expect(launcher).toHaveAttribute('aria-disabled', 'true');
    const selection = () => canvas.getByRole('region', { name: m.library_selection_heading() });
    await expect(
      within(await canvas.findByRole('region', { name: m.library_selection_heading() })).getByText(
        m.library_selection_count({ count: 8 }),
      ),
    ).toBeVisible();
    await chooseShelfView(canvasElement, m.library_view_medium_covers());
    await expect(within(selection()).getByText(m.library_selection_count({ count: 8 }))).toBeVisible();
    await expect(await canvas.findByRole('checkbox', { name: 'Kokoro' })).toBeChecked();
    const review = within(selection()).getByRole('button', { name: m.library_selection_review() });
    await userEvent.click(review);
    const dialog = await within(document.body).findByRole('dialog', { name: m.library_selection_review_title() });
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(review).toHaveFocus());
  },
};

export const MemberRemovalPreview: Story = {
  ...MemberSelected,
  name: 'Return from selection actions to the removal preview',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_page() }));
    const bar = await canvas.findByRole('region', { name: m.library_selection_heading() });
    const more = within(bar).queryByRole('button', { name: m.library_selection_more() });
    if (more) await userEvent.click(more);
    await userEvent.click(await body.findByRole('button', { name: m.library_bulk_entry_remove_action() }));
    const review = await canvas.findByRole('region', { name: m.library_bulk_entry_remove_journey() });
    await waitFor(() => expect(review).toHaveFocus());
    await userEvent.click(within(bar).getByRole('button', { name: m.library_selection_clear() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_selection_start() })).toHaveFocus());
  },
};

export const ShelfInventory: Story = {
  name: 'Inventory of two editions and a work',
  parameters: ownerParameters,
  beforeEach: () => memberShelf('inventory'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=list" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_page() }));
  },
};

export const ChangedInventory: Story = {
  ...ShelfInventory,
  name: 'An edition changed and another left the shelf',
  play: async (context) => {
    await ShelfInventory.play!(context);
    setLibraryMemberStoryState('inventory-changed');
  },
};

export const SelectedOnTwoShelfPages: Story = {
  name: 'Review status on the current page',
  parameters: ownerParameters,
  beforeEach: () => memberShelf('large'),
  render: () => (
    <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library?layout=list" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: shelfVolumeTitle(1) }));
    await jumpToShelfPage(canvasElement, 20);
    await userEvent.click(await canvas.findByRole('checkbox', { name: shelfVolumeTitle(373) }));
    const tray = await canvas.findByRole('region', { name: m.library_selection_heading() });
    await expect(tray).toHaveTextContent(m.library_selection_page_count({ total: 2, here: 1 }));
    await userEvent.click(within(tray).getByRole('button', { name: m.library_selection_review_page() }));
    const dialog = await within(document.body).findByRole('dialog', { name: m.library_selection_review() });
    await expect(dialog.querySelectorAll('[data-selection-review-entry]')).toHaveLength(1);
    await expect(dialog).toHaveTextContent(shelfVolumeTitle(373));
    await expect(dialog).toHaveTextContent(m.library_selection_page_count({ total: 2, here: 1 }));
    await expect(within(dialog).getByRole('combobox', { name: m.library_selection_state_single() })).toBeEnabled();
  },
};

export const FirstUse: Story = {
  name: 'First visit to an empty shelf',
  beforeEach: () => memberShelf('first-use'),
  render: () => <PageStory visitor="Signed In" accountId={chapterReaderId} credentialMode="session" path="/library" />,
};

export const MemberLabel: Story = {
  name: 'Filter by label',
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory visitor="Signed In" path="/library?label=0192f3a0-6c1e-7b2a-9d4e-000000000801&layout=list" />
  ),
};

export const RestartTitleLookup: Story = {
  name: 'Resume an expired title search',
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library?state=completed&type=schema%3ABook&orderBy=title&direction=desc&titleContains=Prince&cursor=expired&layout=list"
    />
  ),
};

export const MemberPreparing: Story = {
  name: 'Prepare a title prefix search',
  beforeEach: () => memberShelf('preparing'),
  render: () => (
    <PageStory visitor="Signed In" path="/library?orderBy=title&direction=asc&layout=list&titlePrefix=The" />
  ),
};

export const PreparingOrderFocus: Story = {
  ...MemberPreparing,
  name: 'Keep focus on the title order while the shelf is preparing',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas }) => {
    const title = (direction: string) => [m.library_sort_by(), m.library_column_title(), direction].join(' ');
    await chooseSortOption(await canvas.findByRole('button', { name: title('A–Z') }), 'Z–A');
    const reversed = await canvas.findByRole('button', { name: title('Z–A') });
    await waitFor(() => expect(reversed).toHaveFocus());
  },
};

export const MemberUnavailable: Story = {
  name: 'Retry loading the shelf',
  beforeEach: () => memberShelf('unavailable'),
  render: () => <PageStory visitor="Signed In" path="/library?state=in_progress&layout=list" />,
};

export const ReadingShelf: Story = {
  name: 'Different books at chapter 2',
  parameters: ownerParameters,
  beforeEach: () => memberShelf('populated'),
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={chapterReaderId}
      path="/library"
      prepareFixture={prepareReadingShelf}
    />
  ),
  play: async ({ canvas }) => {
    await canvas.findByRole('link', { name: /After the Last Tram/ });
    await canvas.findByRole('link', { name: 'Kokoro' });
  },
};
