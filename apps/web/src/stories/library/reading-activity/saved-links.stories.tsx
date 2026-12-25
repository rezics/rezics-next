import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareSavedLinks } from '../../../kernel/fake/favorite-records';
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
