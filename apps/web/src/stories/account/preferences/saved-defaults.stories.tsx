import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { defaultAudienceQuery } from '../../../library/record-audience';
import { favoritesKey } from '../../../favorites/current';
import { chooseSelectOptionByName } from '../../support/select-option';
import { prepareRecords } from '../../../kernel/fake/library-records';
import { prepareSavedLinks } from '../../../kernel/fake/favorite-records';
import {
  editPublicLinkNote,
  prepareFavoriteChoices,
  savePublicLinkElsewhere,
  savedAudience,
} from '../../../kernel/fake/favorite-defaults';
import { storyViewerId } from '../../../kernel/fake/identities';
import { discussionReaderId } from '../../../kernel/fake/thread-reading-page';
import { prepareLikes } from '../../../kernel/fake/like-choice';
import {
  setCollectionStoryMode,
  settingsCollection,
  settingsCurator,
} from '../../../kernel/fake/collection-page-stories';
import { readCollectionPage } from '../../../library/collections/collection-queries';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { subject } from '../../../kernel/recorded/subject.json';
import { PageStory, type PageStoryContext } from '../../page';
import { PresencePreview } from '../../../presence';

const meta = {
  title: 'Account/Preferences/Saved defaults',
  id: 'pages-account-saved-defaults',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'content_favorite.states',
      'content_favorite.list',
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
function prepare(publicDefaults: boolean, delay = false, owner: string = storyViewerId, saved = false) {
  const reset = prepareStoryServerRequests();
  const preferences = readingFixture('default', {
    shelf: { recordAudiences: publicDefaults ? { collection: 'public' } : {} },
  });
  if (delay)
    deliver = preferences.holdNextRead({ signedIn: true, preferences: preferences.initial, securityHref: null });
  const release = prepareRoutedReadingFixture(owner, preferences);
  const clear = prepareFavoriteChoices(undefined, saved);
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

export const OnlineStatus: Story = {
  render: () => (
    <PresencePreview entries={[]}>
      {render('/settings#privacy', () => prepare(false, false, discussionReaderId), discussionReaderId)}
    </PresencePreview>
  ),
};

export const FollowDefault: Story = {
  tags: ['interaction'],
  ...Privacy,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const chooser = () => page.getByRole('combobox', { name: m.library_follow_visibility() });
    const review = () => page.getByRole('link', { name: m.saved_manage_audience() });
    await page.findByRole('combobox', { name: m.library_follow_visibility() });
    await chooseSelectOptionByName(chooser(), new RegExp(m.library_visibility_public()));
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
    await chooseSelectOptionByName(
      page.getByRole('combobox', { name: m.library_collection_new() }),
      m.library_visibility_public(),
    );
    await userEvent.click(page.getByRole('button', { name: m.settings_save_visibility_defaults() }));
    await page.findByText(m.settings_saved(), { exact: true });
    await expect(visibility).toHaveTextContent(m.settings_privacy_private());
    await chooseSelectOptionByName(visibility, m.settings_privacy_public());
    await expect(row.getByText(m.collection_sharing_notes(), { exact: false })).toBeVisible();
    await userEvent.click(row.getByRole('button', { name: m.settings_privacy_use_current() }));
    await expect(settingsCollection()).toEqual(initial);
    await chooseSelectOptionByName(visibility, m.settings_privacy_unlisted());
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
export const PrivateSave: Story = { render: () => render(book) };
async function bookActions(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  const more = () => page.getByRole('button', { name: m.report_more() });
  // The public page can paint before the signed-in menu has replaced its initial trigger.
  await waitFor(() => {
    const states = current?.queryClient.getQueriesData({ queryKey: favoritesKey });
    expect(states).toContainEqual([
      [...favoritesKey, expect.anything(), 'single', { family: 'subject', id: subject.id }],
      expect.objectContaining({ kind: 'states' }),
    ]);
    expect(more()).toBeEnabled();
  });
  async function choose(label: string, beforePress?: () => void) {
    await userEvent.click(more());
    const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
      ? await body.findByRole('dialog', { name: m.report_more() })
      : await body.findByRole('menu');
    const action = await within(menu).findByText(label);
    if (menu.getAttribute('role') === 'dialog')
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await waitFor(() => {
      const button = action.closest('button, [role=menuitem]');
      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute('aria-disabled', 'true');
    });
    beforePress?.();
    await userEvent.click(action);
  }
  return { more, body, choose };
}
export const SavedElsewhere: Story = {
  ...PrivateSave,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const { more, body, choose } = await bookActions(canvasElement);
    await choose(m.favorites_save(), savePublicLinkElsewhere);
    await expect(
      await body.findByText([m.favorites_heading(), m.library_visibility_public()].join(' · ')),
    ).toBeVisible();
    const heading = within(canvasElement).getByRole('heading', { level: 1 });
    expect(canvasElement.ownerDocument.querySelector('[data-slot="toast-title"] bdi')).toHaveTextContent(
      heading.textContent!,
    );
    await expect(savedAudience()).toBe('public');
    await waitFor(() => expect(more()).toHaveFocus());
  },
};
const existing = () => prepare(false, false, storyViewerId, true);
export const ExistingSave: Story = { render: () => render(book, existing) };
export const ProtectPrivateNote: Story = {
  ...ExistingSave,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const { more, body, choose } = await bookActions(canvasElement);
    const review = async (note: string) => {
      const dialog = within(await body.findByRole('alertdialog'));
      expect(dialog.queryByRole('button', { name: m.favorites_remove() })).toBeNull();
      await userEvent.click(dialog.getByRole('button', { name: m.favorites_reload_note() }));
      await expect(await dialog.findByText(note)).toBeVisible();
      expect(dialog.getByText([m.favorites_heading(), m.library_visibility_public()].join(' · '))).toBeVisible();
      expect(savedAudience()).toBe('public');
      return dialog;
    };
    await choose(m.favorites_unsave_link());
    const first = await review('Compare the two translations.');
    editPublicLinkNote('Keep the annotated edition.');
    await userEvent.click(first.getByRole('button', { name: m.favorites_remove() }));
    const changed = await review('Keep the annotated edition.');
    await userEvent.click(changed.getByRole('button', { name: m.action_cancel() }));
    await waitFor(() => expect(more()).toHaveFocus());
    await choose(m.favorites_unsave_link());
    const confirmed = await review('Keep the annotated edition.');
    await userEvent.click(confirmed.getByRole('button', { name: m.favorites_remove() }));
    await waitFor(() => expect(more()).toHaveFocus());
    await waitFor(() => expect(savedAudience()).toBeUndefined());
  },
};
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

function priorSaves() {
  const reset = prepareStoryServerRequests();
  const release = prepareRoutedReadingFixture(
    settingsCurator,
    readingFixture('default', { shelf: { recordAudiences: {} } }),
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
    const review = () => page.getByRole('link', { name: m.library_review_public_links() });
    await page.findByRole('link', { name: m.library_review_public_links() });
    await userEvent.click(review());
    const copy = [
      m.library_visibility_public(),
      'The Little Prince',
      m.favorites_heading(),
      m.saved_manage_audience(),
    ].join(' · ');
    await userEvent.click(await page.findByRole('button', { name: copy }));
    await userEvent.click(await body.findByRole('radio', { name: m.library_visibility_private() }));
    await userEvent.click(body.getByRole('button', { name: m.library_subject_save() }));

    await expect(page.queryByRole('button', { name: copy })).toBeNull();
    current!.router.history.back();
    await waitFor(() => expect(review()).toHaveFocus());
    await expect(page.queryByRole('combobox', { name: m.favorites_save() })).toBeNull();
  },
};
