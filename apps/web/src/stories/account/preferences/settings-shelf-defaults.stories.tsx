import { chooseShelfView, openShelfView } from '../../library/navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';
import { prepareRoutedReadingFixture, readingPageFixture } from '../../../kernel/fake/settings-preferences-reading';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import libraryEntries from '../../../kernel/recorded/library-entries.json';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Account/Preferences/Library View Defaults',
  id: 'pages-account-settings-shelf-defaults',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Library type selection, layout drafts and saved preferences in Shelf settings.',
      },
    },
  },
  beforeEach: () => setLibraryEntriesStoryMode('recorded'),
  render: () => <PageStory visitor="Signed In" path="/settings?reading-state=default#shelf" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

type Interaction = Parameters<NonNullable<Story['play']>>[0];
const movie = 'schema:Movie';

async function draftMovieTable({ canvas, canvasElement, userEvent }: Interaction) {
  const main = within(await canvas.findByRole('main'));
  await userEvent.click(await main.findByText(m.settings_shelf_types_heading(), { selector: 'summary' }));
  const types = within(await main.findByRole('region', { name: m.settings_shelf_types_heading() }));
  const popup = within(canvasElement.ownerDocument.body);
  const save = main.getByRole('button', { name: m.settings_shelf_save() });
  const preferences = readingPageFixture();
  if (!preferences) throw new Error('The active Settings page has no reading fixture');

  async function selectCurrentType() {
    const type = await types.findByRole('combobox', { name: m.settings_shelf_type() });
    await userEvent.click(type);
    const menu = within(await popup.findByRole('listbox'));
    const choices = menu.getAllByRole('option', { name: (name) => name !== m.settings_shelf_type_choose() });
    await expect(choices).toHaveLength(1);
    await userEvent.click(choices[0]!);
  }

  await expect(save).toBeDisabled();
  await userEvent.click(types.getByRole('button', { name: m.settings_shelf_types_load() }));
  await selectCurrentType();
  await expect(await types.findByText('schema:Book', { exact: true })).toBeVisible();
  await expect(types.getByText(m.settings_shelf_type_inherits({ layout: m.library_layout_grid() }))).toBeVisible();

  await userEvent.click(types.getByRole('button', { name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.settings_shelf_types_heading()].join(' · ') }));
  await expect(await types.findByRole('button', { name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.settings_shelf_types_heading()].join(' · ') })).toBeEnabled();
  await waitFor(() => expect(types.getByRole('heading', { name: m.settings_shelf_types_heading() })).toHaveFocus());
  await expect(types.queryByText('schema:Book', { exact: true })).not.toBeInTheDocument();
  await selectCurrentType();
  await expect(await types.findByText('schema:Movie', { exact: true })).toBeVisible();

  await userEvent.click(types.getByRole('combobox', { name: m.settings_shelf_type_layout() }));
  await userEvent.click(await popup.findByRole('option', { name: m.library_layout_table() }));
  await expect(await types.findByText(m.settings_shelf_type_unsaved())).toBeVisible();
  await expect(types.getByText(m.settings_shelf_type_override({ layout: m.library_layout_table() }))).toBeVisible();
  await expect(save).toBeEnabled();
  await expect(preferences.calls).toHaveLength(0);
  return { main, save, preferences };
}

export const TypeLayoutDraft: Story = {
  name: 'Library type layout draft',
  play: async (context) => {
    await draftMovieTable(context);
  },
};

export const SaveLayoutReadback: Story = {
  name: 'Retry the layout save and read it back',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed In" path="/settings?reading-state=lost#shelf" />,
  play: async (context) => {
    const { userEvent } = context;
    const { main, save, preferences } = await draftMovieTable(context);
    await userEvent.click(save);
    const retry = await main.findByRole('button', { name: m.settings_shelf_retry() });
    await expect(preferences.calls).toHaveLength(1);
    const [original] = preferences.calls;
    await expect(original).toMatchObject({ expectedVersion: 0, shelf: { layouts: { 'schema:Movie': 'table' } } });
    const readsBeforeRetry = preferences.reads();
    await userEvent.click(retry);

    const confirmed = m.settings_shelf_write_confirmed({ version: '1' });
    await expect(await main.findByText(confirmed)).toBeVisible();
    const saveAfterRead = await main.findByRole('button', { name: m.settings_shelf_save() });
    await expect(preferences.calls).toEqual([original, original]);
    await expect(preferences.reads()).toBeGreaterThan(readsBeforeRetry);
    await expect(preferences.current()).toMatchObject({ version: 1, shelf: { layouts: { 'schema:Movie': 'table' } } });
    await userEvent.click(main.getByRole('button', { name: m.settings_shelf_use_current() }));
    await expect(main.queryByText(confirmed)).not.toBeInTheDocument();
    await expect(saveAfterRead).toBeDisabled();
  },
};

const journeyAccount = '0192f3a0-6c1e-7b2a-8001-000000000705';
let journeyPage: PageStoryContext | undefined;

function prepareMovieShelfJourney() {
  const releasePreferences = prepareRoutedReadingFixture(journeyAccount);
  const releaseRequests = prepareStoryServerRequests();
  setLibraryEntriesStoryMode('type-filter');
  return () => {
    releasePreferences();
    releaseRequests();
    setLibraryEntriesStoryMode('recorded');
  };
}

function captureJourneyPage(page: PageStoryContext) {
  journeyPage = page;
  return () => {
    if (journeyPage === page) journeyPage = undefined;
  };
}

export const BookOpening: Story = {
  name: 'Choose how a book opens from the shelf',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={journeyAccount}
      credentialMode="session"
      path="/settings#shelf"
      prepareFixture={prepareMovieShelfJourney}
      onReady={captureJourneyPage}
    />
  ),
  play: async ({ canvas }) => {
    await canvas.findByRole('radio', { name: m.settings_shelf_book_read(), checked: true });
    const heading = await canvas.findByRole('heading', { name: m.settings_shelf_heading() });
    await waitFor(() => expect(heading).toHaveFocus());
  },
};

export const SaveMovieLayoutAndOpenLibrary: Story = {
  name: 'Save a Movie layout and open Library',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={journeyAccount}
      credentialMode="session"
      path="/settings#shelf"
      prepareFixture={prepareMovieShelfJourney}
      onReady={captureJourneyPage}
    />
  ),
  play: async (context) => {
    const { canvas, userEvent, canvasElement } = context;
    await canvas.findByRole('heading', { level: 1, name: m.settings_heading() });
    const { main, save, preferences } = await draftMovieTable(context);
    await userEvent.click(save);
    await expect(await main.findByText(m.settings_saved(), { exact: true })).toBeVisible();
    await waitFor(() =>
      expect(preferences.calls).toEqual([
        expect.objectContaining({ expectedVersion: 0, shelf: { layouts: { [movie]: 'table' } } }),
      ]),
    );
    await expect(preferences.current()).toMatchObject({ version: 1, shelf: { layouts: { [movie]: 'table' } } });
    if (!journeyPage) throw new Error('The Settings journey has no mounted router');
    const { router } = journeyPage;
    const readsBeforeLibrary = preferences.reads();
    const openLibrary = main.getByRole('link', { name: m.settings_shelf_type_visit() });
    await expect(openLibrary).toHaveAttribute('href', `/${getLocale()}/library?type=${encodeURIComponent(movie)}`);
    await userEvent.click(openLibrary);

    const address = () => new URL(router.state.location.publicHref, 'https://rezics.invalid');
    await canvas.findByRole('heading', { level: 1, name: m.library_heading() });
    const library = within(canvas.getByRole('main'));
    const shelf = within(await library.findByRole('region', { name: m.library_heading() }));
    const movieTitle = libraryEntries.libraryEntries[0]!.subject.label.value;
    await expect(await shelf.findByRole('link', { name: movieTitle })).toBeVisible();
    await expect(address().searchParams.get('type')).toBe(movie);
    await expect(address().searchParams.has('layout')).toBe(false);
    await expect(preferences.reads()).toBeGreaterThan(readsBeforeLibrary);

    const inherited = await openShelfView(canvasElement);
    await expect(inherited.getByRole('radio', { name: m.library_layout_table() })).toBeChecked();
    await expect(inherited.queryByRole('button', { name: m.library_view_reset() })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(library.getByRole('button', { name: m.library_view() })).toHaveFocus());
    await expect(shelf.getByRole('table')).toBeVisible();

    await chooseShelfView(canvasElement, m.library_view_medium_covers());
    await waitFor(() => expect(address().searchParams.get('layout')).toBe('grid'));
    await expect(address().searchParams.get('size')).toBe('m');
    const override = await openShelfView(canvasElement);
    await expect(override.getByRole('radio', { name: m.library_view_medium_covers() })).toBeChecked();
    await userEvent.click(override.getByRole('button', { name: m.library_view_reset() }));
    await waitFor(() => expect(address().searchParams.has('layout')).toBe(false));
    await waitFor(() => expect(library.getByRole('button', { name: m.library_view() })).toHaveFocus());
    await expect(address().searchParams.has('size')).toBe(false);
    await expect(address().searchParams.get('type')).toBe(movie);
    await expect(await shelf.findByRole('table')).toBeVisible();
    await expect(preferences.calls).toHaveLength(1);

    const readsBeforeSettings = preferences.reads();
    await router.navigate({ href: `/${getLocale()}/settings#shelf` });
    await canvas.findByRole('heading', { level: 1, name: m.settings_heading() });
    await waitFor(() => expect(preferences.reads()).toBeGreaterThan(readsBeforeSettings));
    const reopened = within(canvas.getByRole('main'));
    await userEvent.click(await reopened.findByText(m.settings_shelf_types_heading(), { selector: 'summary' }));
    const types = within(await reopened.findByRole('region', { name: m.settings_shelf_types_heading() }));
    await userEvent.click(await types.findByRole('combobox', { name: m.settings_shelf_type() }));
    const popup = within(canvasElement.ownerDocument.body);
    await userEvent.click(await popup.findByRole('option', { name: m.settings_shelf_type_unknown({ type: movie }) }));
    await expect(types.getByText(m.settings_shelf_type_override({ layout: m.library_layout_table() }))).toBeVisible();
    await expect(reopened.getByRole('button', { name: m.settings_shelf_save() })).toBeDisabled();
    await expect(preferences.calls).toHaveLength(1);
    await expect(preferences.current()).toMatchObject({ version: 1, shelf: { layouts: { [movie]: 'table' } } });
  },
};
