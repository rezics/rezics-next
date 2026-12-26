import { openShelfView } from '../navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { chapterReaderId } from '../../../kernel/fake/library-checkpoint-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { LibraryEntryStateWrite } from '../../../library/entries-read';
import type { ShelfLayout, ShelfSize } from '../../../library/shelf-params';
import { displayLibraryTitle } from '../../../library/title';
import entries from '../../../kernel/recorded/library-entries.json';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { libraryStateOptions } from '../../../library/profiles';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { Release } from '../../../subject/definitions';
import { PageStory, pagePaths } from '../../page';

const meta = {
  beforeEach: () => {
    setLibraryMemberStoryState('populated');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  },
  title: 'Library/Personal Library/Shelf Layouts',
  id: 'patterns-library-entry-layouts',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'personal_library',
      'reading_progress',
      'collections',
      'library_label.list',
      'library_label.assign',
      'library_operation.preview',
      'library_operation.confirm',
    ],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const recordedRelease = definitions.release as unknown as Release;
const activeStateId = libraryStateOptions(recordedRelease, 'schema:Book', 'en')[1]?.id;
const activeStateLabel = () =>
  libraryStateOptions(recordedRelease, 'schema:Book', getLocale())[1]?.label.text ?? m.library_other();

function renderShelf(layout: ShelfLayout, size: ShelfSize, state?: LibraryEntryStateWrite) {
  const query = new URLSearchParams({ layout, size });
  if (state) query.set('state', state);
  return (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={pagePaths['library-entries'] + '?' + query}
    />
  );
}

function story(name: string, layout: ShelfLayout, size: ShelfSize = 'm', state?: LibraryEntryStateWrite): Story {
  return {
    name,
    play: async ({ canvasElement }) => {
      const view = within(canvasElement);
      await view.findByRole('heading', { name: m.library_heading() });
      const picker = await openShelfView(canvasElement);
      const layoutGroup = within(picker.getByRole('group', { name: m.library_layout() }));
      const layoutLabel =
        layout === 'grid'
          ? m.library_layout_grid()
          : layout === 'list'
            ? m.library_layout_list()
            : m.library_layout_table();
      await expect(await layoutGroup.getByRole('button', { name: layoutLabel }).getAttribute('aria-pressed')).toBe(
        'true',
      );
      if (layout === 'grid') {
        const sizeGroup = within(picker.getByRole('group', { name: m.library_size() }));
        const sizeLabel =
          size === 's' ? m.library_size_small() : size === 'l' ? m.library_size_large() : m.library_size_medium();
        await expect(await sizeGroup.getByRole('button', { name: sizeLabel }).getAttribute('aria-pressed')).toBe(
          'true',
        );
      }
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(view.getByRole('button', { name: m.library_shelf_tools() })).toHaveFocus());
      if (state) {
        const status = activeStateLabel();
        await view.findByRole('heading', { name: m.library_tracked_entries_state({ status }) });
        await view.findByRole('link', { name: m.library_clear_state() });
      }
    },
    render: () => renderShelf(layout, size, state),
  };
}

export const GridMedium: Story = story('Grid, medium cards', 'grid');
export const ListLayout: Story = story('List layout', 'list');
export const TableLayout: Story = story('Table layout', 'table');
export const SmallGrid: Story = story('Small cards', 'grid', 's');
export const LargeGrid: Story = story('Large cards', 'grid', 'l');
export const StateFilter: Story = activeStateId
  ? story('State filter', 'grid', 'm', activeStateId)
  : story('State filter', 'grid');

export const TileMenuOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.library_heading() });
    const title = displayLibraryTitle(entries.libraryEntries[0]!.subject.label, getLocale()).text;
    const actionName = m.library_entry_actions({ title });
    const trigger = await canvas.findByRole('button', { name: actionName });
    await waitFor(() => expect(trigger).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(trigger);
    const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const page = within(document.body);
    const menu = sheet ? await page.findByRole('dialog', { name: title }) : await page.findByRole('menu');
    const progress = await within(menu).findByRole(sheet ? 'button' : 'menuitem', {
      name: m.library_progress_index_list_heading(),
    });
    await waitFor(() => expect(progress).toBeVisible());
  },
  render: () => renderShelf('grid', 'm'),
};
