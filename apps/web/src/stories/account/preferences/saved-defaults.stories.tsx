import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { collections } from '../../../kernel/recorded/library-collections.json';
import { defaultAudienceQuery } from '../../../library/record-audience';
import { selectSharedOption } from '../../support/shared-select-interaction';
import { prepareRecords } from '../../../kernel/fake/library-records';
import { prepareSavedLinks } from '../../../kernel/fake/favorite-records';
import { prepareFavoriteChoices, savedAudience } from '../../../kernel/fake/favorite-defaults';
import { storyViewerId } from '../../../kernel/fake/identities';
import { prepareLikes } from '../../../kernel/fake/like-choice';
import {
  setCollectionStoryMode,
  settingsCollection,
  settingsCurator,
} from '../../../kernel/fake/collection-page-stories';
import { readCollectionPage } from '../../../library/collection-queries';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { subject } from '../../../kernel/recorded/subject.json';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Account/Preferences/Saved defaults',
  id: 'pages-account-saved-defaults',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'content_favorite.states',
      'content_favorite.records',
      'content_favorite.save',
      'content_favorite.update',
      'content_favorite.remove',
      'collections',
      'personal_library',
    ],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const book = '/subjects/' + subject.id + '/the-little-prince';
let deliver: (() => void) | undefined;
function prepare(publicDefaults: boolean, delay = false, owner: string = storyViewerId, adverse = false) {
  const reset = prepareStoryServerRequests();
  const preferences = readingFixture('default', {
    shelf: { recordAudiences: publicDefaults ? { favorite: 'public', collection: 'public' } : {} },
  });
  if (delay)
    deliver = preferences.holdNextRead({ signedIn: true, preferences: preferences.initial, securityHref: null });
  const release = prepareRoutedReadingFixture(owner, preferences);
  const clear = prepareFavoriteChoices(undefined, adverse);
  return () => {
    deliver?.();
    deliver = undefined;
    clear();
    release();
    reset();
  };
}
const fromPrivate = () => {
  const release = prepare(false, false, settingsCurator);
  const clearLikes = prepareLikes(true, settingsCurator);
  const clearRecords = prepareRecords(false);
  setCollectionStoryMode('settings', true);
  return () => {
    setCollectionStoryMode('many');
    clearRecords();
    clearLikes();
    release();
  };
};
const fromPublic = () => prepare(true);

let current: PageStoryContext | undefined;
function capture(context: PageStoryContext) {
  current = context;
  return () => {
    if (current === context) current = undefined;
  };
}
function render(path: string, fixture = fromPublic, accountId: string = storyViewerId) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      path={path}
      credentialMode="session"
      prepareFixture={fixture}
      nativeFavorites
      previewNewTabs
      onReady={capture}
    />
  );
}

export const Privacy: Story = { render: () => render('/settings#privacy', fromPrivate, settingsCurator) };

export const FollowDefault: Story = {
  tags: ['interaction'],
  ...Privacy,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const chooser = () => page.getByRole('combobox', { name: m.library_follow_visibility() });
    const review = () => page.getByRole('link', { name: m.saved_manage_audience() });
    await page.findByRole('combobox', { name: m.library_follow_visibility() });
    await selectSharedOption(chooser(), new RegExp(m.library_visibility_public()));
    await userEvent.click(page.getByRole('button', { name: m.settings_save_visibility_defaults() }));
    await page.findByText(m.settings_saved(), { exact: true });
    await userEvent.click(review());
    const name = [
      m.library_visibility_private(),
      'The Little Prince',
      m.library_nav_following(),
      m.saved_manage_audience(),
    ].join(' · ');
    await expect(await page.findByRole('button', { name })).toBeEnabled();
    current!.router.history.back();
    await waitFor(() => expect(review()).toHaveFocus());
    await expect(chooser()).toHaveTextContent(m.library_visibility_public());
  },
};

export const ExistingCollection: Story = {
  ...Privacy,
  tags: ['interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const initial = settingsCollection()!;
    const link = () => page.findByRole('link', { name: initial.title });
    const row = within((await link()).closest('li')!);
    const visibility = row.getByRole('combobox');
    const liked = (await page.findByRole('link', { name: m.library_dynamic_liked() })).closest('li')!;
    await expect(within(liked).queryByRole('combobox')).toBeNull();
    await selectSharedOption(
      page.getByRole('combobox', { name: m.library_collection_new() }),
      m.library_visibility_public(),
    );
    await userEvent.click(page.getByRole('button', { name: m.settings_save_visibility_defaults() }));
    await page.findByText(m.settings_saved(), { exact: true });
    await expect(visibility).toHaveTextContent(m.settings_privacy_private());
    await selectSharedOption(visibility, m.settings_privacy_public());
    await expect(row.getByText(m.collection_sharing_notes(), { exact: false })).toBeVisible();
    await userEvent.click(row.getByRole('button', { name: m.settings_privacy_use_current() }));
    await expect(settingsCollection()).toEqual(initial);
    await selectSharedOption(visibility, m.settings_privacy_unlisted());
    await expect(settingsCollection()).toEqual(initial);
    await userEvent.click(row.getByRole('button', { name: m.settings_privacy_save_choice() }));
    await row.findByText(m.settings_saved());
    await expect(settingsCollection()).toMatchObject({ visibility: 'unlisted', revision: initial.revision + 1 });
    const opener = await link();
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const preview = await page.findByRole('button', { name: m.collection_reading_public_order() });
    await userEvent.click(preview);
    const visitor = await readCollectionPage({ data: { id: initial.id, credentialMode: 'anonymous' } });
    if ('preparing' in visitor) throw new Error('Expected a readable collection');
    const visible = canvasElement.querySelector('[data-collection-public-order]')!;
    await expect(visible).toHaveTextContent(visitor.members[0]!.note!);
    await expect(visible).not.toHaveTextContent('Kokoro');
    await expect(page.queryByRole('button', { name: m.library_collection_edit() })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.rw_collections_back() }));
    await expect(preview).toHaveFocus();
    current!.router.history.back();
    const returned = await link();
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(within(returned.closest('li')!).getByRole('combobox')).toHaveTextContent(
      m.settings_privacy_unlisted(),
    );
    await expect(page.getByRole('combobox', { name: m.library_collection_new() })).toHaveTextContent(
      m.library_visibility_public(),
    );
  },
};
export const SaveLink: Story = { render: () => render(book) };
const mixed = () => prepare(false, false, storyViewerId, true);
export const MixedCopies: Story = { render: () => render(book, mixed) };
export const NewCollection: Story = { render: () => render('/collections/new') };

const delayed = () => prepare(true, true);
export const LateDefault: Story = {
  tags: ['interaction'],
  render: () => render('/collections/new', delayed),
  async play({ canvasElement }) {
    const main = within(await within(canvasElement).findByRole('main'));
    const privateChoice = await main.findByRole('radio', { name: new RegExp(m.library_visibility_private()) });
    await waitFor(() => expect(current?.queryClient.isFetching({ queryKey: defaultAudienceQuery })).toBe(1));
    await userEvent.click(privateChoice);
    deliver?.();
    await waitFor(() =>
      expect(current?.queryClient.getQueriesData({ queryKey: defaultAudienceQuery })[0]?.[1]).toMatchObject({
        choices: { collection: 'public' },
      }),
    );
    await expect(privateChoice).toBeChecked();
    await expect(canvasElement.querySelector('[data-collection-create-review]')).toHaveTextContent(
      m.library_visibility_private(),
    );
  },
};

export const OverrideOneLink: Story = {
  render: () => render('/settings#privacy', () => prepare(false)),
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const popups = within(canvasElement.ownerDocument.body);
    await selectSharedOption(
      await page.findByRole('combobox', { name: m.favorites_save() }),
      m.library_visibility_public(),
    );
    await userEvent.click(page.getByRole('button', { name: m.settings_save_visibility_defaults() }));
    await page.findByText(m.settings_saved(), { exact: true });
    await current!.router.navigate({ href: '/' + getLocale() + book });
    await waitFor(() => expect(page.queryByRole('combobox', { name: m.favorites_save() })).toBeNull());
    const main = within(await page.findByRole('main'));
    const open = async (expected = m.library_visibility_public()) => {
      await userEvent.click((await main.findAllByRole('button', { name: m.report_more() }))[0]!);
      await userEvent.click(await popups.findByText(m.favorites_save(), { exact: true }));
      const dialog = within(await popups.findByRole('dialog', { name: m.favorites_save_to() }));
      await expect(await dialog.findByRole('combobox')).toHaveTextContent(expected);
      return dialog;
    };
    const picker = await open();
    const winter = collections[0]!;
    await userEvent.click(await picker.findByRole('radio', { name: winter.title }));
    await selectSharedOption(await picker.findByRole('combobox'), m.library_visibility_private());
    await userEvent.click(picker.getByRole('button', { name: m.favorites_save() }));
    await waitFor(() => expect(savedAudience(winter.id)).toBe('private'));
    await waitFor(() => expect(popups.queryByRole('dialog')).toBeNull());
    const next = await open();
    await userEvent.click(next.getByRole('button', { name: m.favorites_save() }));
    await waitFor(() => expect(savedAudience()).toBe('public'));
    await expect(savedAudience(winter.id)).toBe('private');
    await waitFor(() => expect(popups.queryByRole('dialog')).toBeNull());
    const saved = await open();
    await expect(saved.getByRole('radio', { name: winter.title })).toHaveAccessibleDescription(
      m.favorites_saved() + ' · ' + m.library_visibility_private(),
    );
    await selectSharedOption(saved.getByRole('combobox'), m.library_visibility_private());
    await expect(saved.queryByRole('button', { name: m.favorites_unsave() })).toBeNull();
    await userEvent.click(saved.getByRole('button', { name: m.settings_privacy_save_choice() }));
    await saved.findByRole('status');
    await waitFor(() => expect(savedAudience()).toBe('private'));
    await userEvent.click(saved.getByRole('button', { name: m.action_cancel() }));
    await waitFor(() => expect(popups.queryByRole('dialog')).toBeNull());
    const returned = await open(m.library_visibility_private());
    await userEvent.click(returned.getByRole('radio', { name: winter.title }));
    await expect(await returned.findByRole('combobox')).toHaveTextContent(m.library_visibility_private());
    await userEvent.click(returned.getByRole('button', { name: m.action_cancel() }));
    await current!.router.navigate({ href: '/' + getLocale() + '/collections/new' });
    const privateChoice = await page.findByRole('radio', { name: new RegExp(m.library_visibility_private()) });
    await waitFor(() => expect(privateChoice).toBeChecked());
  },
};

export const RetryOneCopy: Story = {
  render: () => render('/settings#privacy', mixed),
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await expect(await page.findByRole('combobox', { name: m.favorites_save() })).toHaveTextContent(
      m.library_visibility_private(),
    );
    await current!.router.navigate({ href: '/' + getLocale() + book });
    await waitFor(() => expect(page.queryByRole('combobox', { name: m.favorites_save() })).toBeNull());
    const main = within(await page.findByRole('main'));
    const popups = within(canvasElement.ownerDocument.body);
    await userEvent.click((await main.findAllByRole('button', { name: m.report_more() }))[0]!);
    await userEvent.click(await popups.findByText(m.favorites_save(), { exact: true }));
    const dialog = within(await popups.findByRole('dialog', { name: m.favorites_save_to() }));
    const retry = await dialog.findByRole('button', { name: m.status_retry() });
    await expect(dialog.queryByRole('combobox')).toBeNull();
    await userEvent.click(retry);
    const hide = async () => {
      const control = await dialog.findByRole('combobox');
      await expect(control).toHaveTextContent(m.library_visibility_public());
      await selectSharedOption(control, m.library_visibility_private());
      dialog.getByRole('button', { name: m.settings_privacy_save_choice() }).focus();
      await userEvent.keyboard('{Enter}');
    };
    await hide();
    await dialog.findByText(m.favorites_action_failed());
    await expect(savedAudience()).toBe('public');
    await hide();
    await waitFor(() => expect(savedAudience()).toBe('private'));
    await waitFor(() => expect(dialog.getByRole('status')).toHaveTextContent(m.library_visibility_private()));
    await expect(savedAudience(collections[1]!.id)).toBe('public');
    await expect(dialog.getByRole('radio', { name: collections[1]!.title })).toHaveAccessibleDescription(
      m.favorites_saved() + ' · ' + m.library_visibility_public(),
    );
  },
};
function priorSaves() {
  const reset = prepareStoryServerRequests();
  const release = prepareRoutedReadingFixture(
    settingsCurator,
    readingFixture('default', { shelf: { recordAudiences: { favorite: 'public' } } }),
  );
  const links = prepareSavedLinks();
  const likes = prepareLikes(true, settingsCurator);
  setCollectionStoryMode('settings', true);
  return () => {
    links();
    likes();
    setCollectionStoryMode('many');
    release();
    reset();
  };
}
export const PublicSaves: Story = { render: () => render('/settings#privacy', priorSaves, settingsCurator) };
export const ReviewEarlierLinks: Story = {
  ...PublicSaves,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const chooser = () => page.getByRole('combobox', { name: m.favorites_save() });
    const review = () => page.getByRole('link', { name: m.library_review_public_links() });
    await waitFor(() => expect(chooser()).toHaveTextContent(m.library_visibility_public()));
    await selectSharedOption(chooser(), m.library_visibility_private());
    await userEvent.click(page.getByRole('button', { name: m.settings_save_visibility_defaults() }));
    await page.findByText(m.settings_saved(), { exact: true });
    await userEvent.click(review());
    const copy = [
      m.library_visibility_public(),
      'The Little Prince',
      m.favorites_heading(),
      m.saved_manage_audience(),
    ].join(' · ');
    const other = [
      m.library_visibility_public(),
      'The Little Prince',
      m.favorites_destination_collection({ title: 'Books I come back to' }),
      m.saved_manage_audience(),
    ].join(' · ');
    await userEvent.click(await page.findByRole('button', { name: copy }));
    await userEvent.click(await body.findByRole('radio', { name: m.library_visibility_private() }));
    await userEvent.click(body.getByRole('button', { name: m.library_subject_save() }));
    await expect(await page.findByRole('button', { name: other })).toBeEnabled();
    await expect(page.queryByRole('button', { name: copy })).toBeNull();
    current!.router.history.back();
    await waitFor(() => expect(review()).toHaveFocus());
    await expect(chooser()).toHaveTextContent(m.library_visibility_private());
  },
};
