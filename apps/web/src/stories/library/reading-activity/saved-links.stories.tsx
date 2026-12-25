import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { posts } from '../../../kernel/recorded/thread-posts.json';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareSavedLinks } from '../../../kernel/fake/favorite-records';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { settingsCurator, setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import { PageStory, pagePaths } from '../../page';

function prepareFixture() {
  const release = prepareStoryServerRequests();
  const reset = prepareSavedLinks();
  return () => {
    reset();
    release();
  };
}

export default {
  title: 'Library/Reading Activity/Saved links',
  id: 'pages-library-saved-links',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'collections', 'content_favorite.update', 'content_favorite.records'],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library/records?kind=favorites"
      credentialMode="session"
      accountId="01a17a3a-20f5-72aa-9f14-f4cc56678189"
      prepareFixture={prepareFixture}
    />
  ),
} satisfies Meta;

function readingList() {
  const release = prepareStoryServerRequests();
  const reset = prepareSavedLinks(getLocale());
  return () => {
    reset();
    release();
  };
}

export const SavedItems: StoryObj = {
  parameters: {
    admitted: [
      'personal_library',
      'collections',
      'content_favorite.list',
      'content_favorite.update',
      'content_favorite.remove',
      'content_favorite.records',
    ],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/favorites"
      credentialMode="session"
      accountId={settingsCurator}
      prepareFixture={readingList}
      nativeFavorites
    />
  ),
};
export const ManageCopies: StoryObj = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library/records?kind=favorites"
      credentialMode="session"
      accountId={settingsCurator}
      prepareFixture={readingList}
      nativeFavorites
    />
  ),
};
export const SharedLinks: StoryObj = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={'/library/records?kind=favorites&accountId=' + settingsCurator}
      credentialMode="anonymous"
      prepareFixture={readingList}
    />
  ),
};

function prepareCollection() {
  setCollectionStoryMode('settings');
  const release = prepareFixture();
  return () => {
    release();
    setCollectionStoryMode('many');
  };
}

export const InCollection: StoryObj = {
  parameters: {
    admitted: [
      'personal_library',
      'collections',
      'content_favorite.list',
      'content_favorite.update',
      'content_favorite.remove',
      'content_favorite.records',
    ],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths['library-collection']}
      credentialMode="session"
      accountId={settingsCurator}
      nativeFavorites
      prepareFixture={prepareCollection}
    />
  ),
};

export const Destinations: StoryObj = {};
export const PublicLinks: StoryObj = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library/records?kind=favorites&audience=public"
      credentialMode="session"
      accountId="01a17a3a-20f5-72aa-9f14-f4cc56678189"
      prepareFixture={prepareFixture}
    />
  ),
};

export const HideOneCopy: StoryObj = {
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const book = 'The Little Prince';
    const collection = m.favorites_destination_collection({ title: 'Books I come back to' });
    const visibility = (audience: string, location: string) =>
      canvas.findByRole('button', { name: [audience, book, location, m.saved_manage_audience()].join(' · ') });
    const first = () => visibility(m.library_visibility_public(), m.favorites_heading());
    const initial = await first();
    await waitFor(() => expect(initial).toBeEnabled());
    await userEvent.click(await canvas.findByRole('button', { name: m.favorites_next() }));
    await userEvent.click(await visibility(m.library_visibility_public(), collection));
    await userEvent.click(await body.findByRole('radio', { name: m.library_visibility_private() }));
    await userEvent.click(body.getByRole('button', { name: m.library_subject_save() }));
    await expect(await visibility(m.library_visibility_private(), collection)).toBeEnabled();
    await expect(await canvas.findByText(book + ' · ' + collection)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_entries_first_page() }));
    await expect(await first()).toBeEnabled();
  },
};
export const EditOneReply: StoryObj = {
  ...SavedItems,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const firstNote = 'Check the translation before the reading group.';
    const changed = 'Compare both translations on Friday.';
    const first = within((await page.findByText(firstNote)).closest('li')!);
    const label = first.getByRole('link').getAttribute('aria-label');
    const second = page.getByRole('link', {
      name: (name) => name.startsWith(m.favorites_post_in({ title: 'Letters from B-612' })) && name !== label,
    });
    await expect(first.getByRole('link')).not.toHaveAttribute('href', second.getAttribute('href'));
    await userEvent.click(first.getByRole('button', { name: m.favorites_edit_note() }));
    const note = await first.findByRole('textbox', { name: m.favorites_private_note() });
    await expect(note).toHaveFocus();
    await userEvent.clear(note);
    await userEvent.type(note, changed);
    await userEvent.click(first.getByRole('button', { name: m.favorites_save_note() }));
    await expect(await first.findByText(changed)).toBeVisible();
    await expect(second.closest('li')).not.toHaveTextContent(changed);
    await userEvent.click(first.getByRole('link'));
    await waitFor(() => expect(canvasElement.ownerDocument.getElementById('post-' + posts[1]!.id)).toBeVisible());
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(page.getByRole('link', { name: label! })).toHaveFocus());
    await expect(page.getByText(changed)).toBeVisible();
  },
};
