import { pageNavigationLabels } from '@rezics/ui/page-navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { collection } from '../../../kernel/recorded/library-collection.json';
import { posts } from '../../../kernel/recorded/thread-posts.json';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  changeSavedNoteElsewhere,
  interruptRecordRead,
  prepareSavedLinks,
  prepareUnavailableSaves,
  withholdSavedPost,
} from '../../../kernel/fake/favorite-records';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { settingsCurator } from '../../../kernel/fake/collection-page-stories';
import { PageStory } from '../../page';

function prepareFixture() {
  const release = prepareStoryServerRequests();
  const reset = prepareSavedLinks();
  return () => {
    reset();
    release();
  };
}

export default {
  title: 'Library/Reading Activity/Favorites',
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

function readingList(mode?: 'archive' | 'unavailable') {
  const release = prepareStoryServerRequests();
  const reset =
    mode === 'unavailable' ? prepareUnavailableSaves(getLocale()) : prepareSavedLinks(getLocale(), mode === 'archive');
  return () => {
    reset();
    release();
  };
}

function unavailableSaves() {
  return readingList('unavailable');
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
  async play({ canvasElement }) {
    await waitFor(() => expect(canvasElement.querySelector('[data-favorite-id]')).toBeVisible(), { timeout: 15_000 });
  },
};

export const UnavailableSaves: StoryObj = {
  ...SavedItems,
  name: 'Unavailable saves from the same minute',
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/favorites"
      credentialMode="session"
      accountId={settingsCurator}
      prepareFixture={unavailableSaves}
      nativeFavorites
    />
  ),
};

export const ChangedNote: StoryObj = {
  ...UnavailableSaves,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await page.findAllByText(m.favorites_content_unavailable());
    const row = canvasElement.querySelectorAll<HTMLElement>('[data-favorite-id]')[2]!;
    const item = within(row);
    await userEvent.click(item.getByRole('button', { name: new RegExp(m.library_copy_more_actions()) }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: m.favorites_remove() }));
    const dialog = () => body.findByRole('dialog', { name: (name) => name.startsWith(m.favorites_remove() + ' · ') });
    for (const note of ['Compare the translations.', 'Check the revised chapter.']) {
      changeSavedNoteElsewhere(row.dataset.favoriteId!, note);
      await userEvent.click(within(await dialog()).getByRole('button', { name: m.rw_personal_confirm() }));
      await waitFor(async () => expect(within(await dialog()).getByText(note)).toBeVisible());
    }
    await userEvent.click(within(await dialog()).getByRole('button', { name: m.rw_personal_confirm() }));
    await waitFor(() => expect(row).not.toBeInTheDocument());
  },
};

export const CompareChangedNote: StoryObj = {
  ...UnavailableSaves,
  name: 'Compare a changed private note with your draft',
  async play({ canvasElement }) {
    const body = within(canvasElement.ownerDocument.body);
    await within(canvasElement).findAllByText(m.favorites_content_unavailable());
    const row = canvasElement.querySelectorAll<HTMLElement>('[data-favorite-id]')[2]!;
    await userEvent.click(within(row).getByRole('button', { name: new RegExp(m.library_copy_more_actions()) }));
    await userEvent.click(await body.findByRole('button', { name: m.favorites_add_note() }));
    const field = await body.findByRole('textbox', { name: m.favorites_private_note() });
    await userEvent.type(field, 'Look up the first edition.');
    changeSavedNoteElsewhere(row.dataset.favoriteId!, 'Compare the translations.');
    await userEvent.click(body.getByRole('button', { name: m.favorites_save_note() }));
    await expect(await body.findByRole('button', { name: m.favorites_replace_note() })).toBeEnabled();
    await expect(field).toHaveValue('Look up the first edition.');
    await expect(
      within(field.closest<HTMLElement>('[role="dialog"]')!).getByText('Compare the translations.'),
    ).toBeVisible();
  },
};

export const ManageFavorites: StoryObj = {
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
  async play({ canvasElement }) {
    const source = await within(canvasElement).findByRole('link', { name: collection.title });
    await expect(source).toHaveAttribute('href', `/${getLocale()}/collections/${collection.id}`);
  },
};
function olderSaves() {
  return readingList('archive');
}
export const OlderSaves: StoryObj = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library/records?kind=favorites"
      credentialMode="session"
      accountId={settingsCurator}
      prepareFixture={olderSaves}
      nativeFavorites
    />
  ),
};

export const ReturnToReply: StoryObj = {
  ...OlderSaves,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const pager = () => within(page.getByRole('navigation', { name: m.library_shelf_address_cursor() }));
    const current = (number: number) =>
      pager().getByRole('status', { name: m.library_window_number({ page: number }) });
    async function advance(number: number) {
      const target = () => pager().getByRole('button', { name: m.library_window_number({ page: number }) });
      await waitFor(() => expect(target()).toBeEnabled());
      await userEvent.click(target());
      await waitFor(() => expect(current(number)).toBeVisible());
    }
    const reply = () =>
      page.findByRole('link', { name: (name) => name.startsWith('Mira Okabe · ' + m.own_drafts_reply()) });
    for (let number = 2; number <= 10; number++) await advance(number);
    const gap = () => pager().getByRole('button', { name: pageNavigationLabels(getLocale()).jump });
    await waitFor(() => expect(gap()).toBeEnabled());
    await userEvent.click(gap());
    await userEvent.type(
      await within(canvasElement.ownerDocument.body).findByRole('textbox', {
        name: pageNavigationLabels(getLocale()).jump,
      }),
      '2{Enter}',
    );
    await waitFor(() => expect(current(2)).toBeVisible());
    await advance(10);
    await userEvent.click(await reply());
    const document = canvasElement.ownerDocument;
    await waitFor(() => expect(document.getElementById('post-' + posts[2]!.id)).toBeVisible());
    interruptRecordRead();
    document.defaultView!.history.back();
    await userEvent.click(await page.findByRole('button', { name: m.library_window_retry() }));
    await expect(await reply()).toHaveFocus();
    await expect(current(10)).toBeVisible();

    await userEvent.click(await reply());
    await waitFor(() => expect(document.getElementById('post-' + posts[2]!.id)).toBeVisible());
    withholdSavedPost(posts[2]!.id);
    document.defaultView!.history.back();
    await expect(await page.findByText(m.library_records_missing())).toBeVisible();
    await expect(current(10)).toBeVisible();
    await expect(
      page.getByRole('link', { name: (name) => name.startsWith('Mira Okabe · ' + m.own_drafts_post()) }),
    ).not.toHaveFocus();
  },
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

export const Records: StoryObj = {};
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

export const EditOneReply: StoryObj = {
  ...SavedItems,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const firstNote = 'Check the translation before the reading group.';
    const changed = 'Compare both translations on Friday.';
    const first = within((await page.findByText(firstNote)).closest('li')!);
    const name = (label: string) => label.startsWith('Mira Okabe · ' + m.own_drafts_post());
    await expect(first.getByRole('link', { name })).toHaveTextContent('Letters from B-612');
    const second = page.getByRole('link', {
      name: (name) => name.startsWith('Mira Okabe · ' + m.own_drafts_reply()),
    });
    await expect(second).toHaveAttribute(
      'href',
      expect.stringContaining('?post=' + posts[2]!.id + '#post-' + posts[2]!.id),
    );
    await expect(canvasElement).not.toHaveTextContent('The rose was unique');
    await expect(first.getByRole('link')).not.toHaveAttribute('href', second.getAttribute('href'));
    const more = (label: string) => label.startsWith(m.library_copy_more_actions());
    await userEvent.click(first.getByRole('button', { name: more }));
    await userEvent.click(first.getByRole('button', { name: m.favorites_edit_note() }));
    const note = await first.findByRole('textbox', { name: m.favorites_private_note() });
    await expect(note).toHaveFocus();
    await userEvent.clear(note);
    await userEvent.type(note, changed);
    await userEvent.click(first.getByRole('button', { name: m.favorites_save_note() }));
    const updated = (await page.findByText(changed, { selector: 'bdi' })).closest('li')!;
    const source = within(updated).getByRole('link', { name });
    await expect(source).toBeVisible();
    await expect(page.getAllByText(changed)).toHaveLength(1);
    await userEvent.click(source);
    await waitFor(() => expect(canvasElement.ownerDocument.getElementById('post-' + posts[1]!.id)).toBeVisible());
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(page.getByRole('link', { name })).toHaveFocus());
    await expect(page.getByText(changed)).toBeVisible();

    // A later visit loses access. Keep the owner's note and withdraw all source details on Back.
    await userEvent.click(page.getByRole('link', { name }));
    await waitFor(() => expect(canvasElement.ownerDocument.getElementById('post-' + posts[1]!.id)).toBeVisible());
    withholdSavedPost(posts[1]!.id);
    canvasElement.ownerDocument.defaultView!.history.back();
    const unavailable = (await page.findByText(m.favorites_content_unavailable(), { selector: 'li p' })).closest('li')!;
    await expect(unavailable).toHaveTextContent(changed);
    await expect(unavailable).not.toHaveTextContent('Mira Okabe');
    await expect(within(unavailable).queryByRole('link')).toBeNull();
    await userEvent.click(within(unavailable).getByRole('button', { name: more }));
    await expect(within(unavailable).getByRole('button', { name: m.favorites_edit_note() })).toBeEnabled();
  },
};

async function chooseKind(canvasElement: HTMLElement, current: string, next: string) {
  const name = [m.favorites_filter_kind(), current].join(' · ');
  await userEvent.click(await within(canvasElement).findByRole('button', { name }));
  const choice = await within(canvasElement.ownerDocument.body).findByRole('button', { name: next });
  await userEvent.click(choice);
  await waitFor(() => expect(choice).not.toBeVisible());
}

async function selectReply(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await chooseKind(canvasElement, m.favorites_filter_all(), m.favorites_filter_posts());
  const reply = page.getByRole('link', { name: (name) => name.startsWith('Mira Okabe · ' + m.own_drafts_reply()) });
  await expect(page.queryByRole('checkbox')).toBeNull();
  await userEvent.click(page.getByRole('button', { name: m.favorites_select() }));
  await expect(page.getAllByRole('checkbox')).toHaveLength(2);
  await userEvent.click(reply);
  await expect(within(reply.closest('li')!).getByRole('checkbox')).toBeChecked();
  await expect(page.getByRole('button', { name: m.favorites_copy_links({ count: 1 }) })).toBeVisible();
}

export const SelectedReply: StoryObj = {
  ...SavedItems,
  name: 'Copy a saved reply or move it to the top',
  async play({ canvasElement }) {
    await selectReply(canvasElement);
  },
};

export const SelectSavedPosts: StoryObj = {
  ...SavedItems,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await selectReply(canvasElement);
    // A different filter must never carry a hidden post into the next copy or move.
    await chooseKind(canvasElement, m.favorites_filter_posts(), m.favorites_pages());
    await expect(page.queryByRole('checkbox')).toBeNull();
    await expect(page.queryByRole('button', { name: m.favorites_copy_links({ count: 1 }) })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.favorites_select() }));
    await expect(page.queryByRole('checkbox', { checked: true })).toBeNull();
  },
};
