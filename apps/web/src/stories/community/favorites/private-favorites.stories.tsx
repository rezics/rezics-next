import { chooseSortOption } from '../../support/sort-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { SaveDialog, SavedPagesContext } from '../../../favorites/save-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Toaster } from '@rezics/ui/toaster';
import { useRef, useState } from 'react';
import type { FavoriteEntry, FavoriteSort } from '../../../favorites/contract';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareSavedLinks } from '../../../kernel/fake/favorite-records';
import { PageStory, PatternStory, type PageStoryContext } from '../../page';
import { FavoritesList } from '../../../favorites/list';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const entries: FavoriteEntry[] = [
  {
    id: 'favorite-discussion',
    audience: 'public',
    note: null,
    addedAt: '2026-11-17T01:00:00.000Z',
    updatedAt: '2026-11-17T01:00:00.000Z',
    target: { family: 'thread', id: 'discussion-1', title: 'Reading Field Notes' },
  },
  {
    id: 'favorite-post',
    audience: 'private',
    note: 'Return to the translation discussion.',
    addedAt: '2026-11-18T01:00:00.000Z',
    updatedAt: '2026-11-18T01:00:00.000Z',
    target: {
      threadId: 'discussion-1',
      family: 'post',
      id: 'post-2',
      title: 'Reading Field Notes',
      post: { authorId: 'mira', createdAt: '2026-11-11T13:11:00Z', isReply: true },
      author: { id: 'mira', displayName: 'Mira Okabe', handle: 'mira', avatar: null },
    },
  },
  {
    id: 'favorite-reply',
    audience: 'public',
    note: null,
    addedAt: '2026-11-18T01:00:00.000Z',
    updatedAt: '2026-11-18T01:00:00.000Z',
    target: {
      threadId: 'discussion-1',
      family: 'post',
      id: 'post-3',
      title: 'Reading Field Notes',
      post: { authorId: 'jonas', createdAt: '2026-11-11T14:24:00Z', isReply: true },
      author: { id: 'jonas', displayName: 'Jonas Lind', handle: 'jonas', avatar: null },
    },
  },
  {
    id: 'favorite-hidden',
    audience: 'private',
    note: 'Review my notes next week.',
    addedAt: '2026-11-16T01:00:00.000Z',
    updatedAt: '2026-11-16T01:00:00.000Z',
    target: null,
  },
];

function PrivateFavoritesFixture({
  empty = false,
  readOnly = false,
  failFirstNote = false,
}: {
  empty?: boolean;
  readOnly?: boolean;
  failFirstNote?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const failNext = useRef(failFirstNote);
  const [saved, setSaved] = useState(
    empty
      ? []
      : readOnly
        ? [
            ...entries,
            {
              ...entries[0]!,
              id: 'edition-discussion',
              note: 'Follow up with the revised translation and the editor’s footnotes. Compare the two printings before responding.',
              target: {
                family: 'thread' as const,
                id: 'discussion-3',
                title: 'How did the annotated edition change the final chapter of The Book of Lost Languages?',
              },
            },
          ]
        : entries,
  );
  const [sort, setSort] = useState<FavoriteSort>('manual');
  const visible =
    sort === 'manual'
      ? saved
      : [...saved].sort((left, right) =>
          sort === 'oldest' ? left.addedAt.localeCompare(right.addedAt) : right.addedAt.localeCompare(left.addedAt),
        );
  return (
    <PatternStory path="/favorites" visitor="Signed In">
      <main className="px-4 py-6">
        <FavoritesList
          linkVisit={readOnly ? undefined : () => true}
          entries={visible}
          sort={sort}
          loading={false}
          updating={false}
          failed={failed}
          canUpdate={!readOnly}
          canRemove={!readOnly}
          onSort={setSort}
          onCommand={(command, onSuccess) => {
            if (command.kind === 'annotate' && failNext.current) {
              failNext.current = false;
              setFailed(true);
              return;
            }
            setFailed(false);
            if (
              (command.kind === 'annotate' || command.kind === 'remove') &&
              saved.find((entry) => entry.id === command.id)?.note !== command.expectedNote
            )
              return;
            setSaved((current) => {
              if (command.kind === 'remove') return current.filter((entry) => entry.id !== command.id);
              if (command.kind === 'visibility')
                return current.map((entry) =>
                  entry.id === command.id ? { ...entry, audience: command.audience } : entry,
                );
              if (command.kind === 'move') {
                const moving = current.find((entry) => entry.id === command.id);
                return moving ? [moving, ...current.filter((entry) => entry !== moving)] : current;
              }
              if (command.kind === 'annotate')
                return current.map((entry) => (entry.id === command.id ? { ...entry, note: command.note } : entry));
              return current;
            });
            onSuccess?.();
          }}
        />
      </main>
    </PatternStory>
  );
}

const meta = {
  id: 'interfaces-community-favorites',
  title: 'Community/Favorites',
  component: PrivateFavoritesFixture,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof PrivateFavoritesFixture>;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareFinder() {
  const release = prepareStoryServerRequests();
  const reset = prepareSavedLinks();
  return () => {
    reset();
    release();
  };
}

let finder: PageStoryContext | undefined;

function captureFinder(page: PageStoryContext) {
  finder = page;
  return () => {
    if (finder === page) finder = undefined;
  };
}

export const HeaderFinder: Story = {
  parameters: { admitted: ['content_favorite.list', 'content_favorite.update', 'personal_library'] },
  render: () => (
    <PageStory
      path="/favorites?sort=oldest"
      visitor="Signed In"
      credentialMode="session"
      accountId="01a17a3a-20f5-72aa-9f14-f4cc56678189"
      prepareFixture={prepareFinder}
      onReady={captureFinder}
    />
  ),
  async play({ canvas }) {
    await canvas.findByText('Compare the earlier translation.', {}, { timeout: 15_000 });
    const name = [m.favorites_heading(), m.favorites_filter_loaded(), m.favorites_filter_note()].join(' · ');
    await canvas.findByRole('searchbox', { name });
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_window_number({ page: 2 }) })).toBeEnabled());
  },
};

export const HideUnavailableLink: Story = {
  ...HeaderFinder,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const note = 'Compare the earlier translation.';
    const row = () => within(page.getByText(note).closest('li')!);
    await page.findByText(note);
    await userEvent.click(
      row().getByRole('button', { name: (name) => name.startsWith(m.library_copy_more_actions()) }),
    );
    const edit = await body.findByRole('button', {
      name: [
        m.library_visibility_public(),
        m.favorites_content_unavailable(),
        m.favorites_heading(),
        m.saved_manage_audience(),
      ].join(' · '),
    });
    await userEvent.click(edit);
    await userEvent.click(await body.findByRole('radio', { name: m.library_visibility_private() }));
    await expect(row().queryByRole('button', { name: m.favorites_remove() })).toBeNull();
    await userEvent.click(body.getByRole('button', { name: m.library_subject_save() }));
    await waitFor(() => expect(row().getByText(m.library_visibility_private())).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await expect(row().queryByRole('link')).toBeNull();
    await expect(row().queryByRole('button', { name: new RegExp(m.saved_manage_audience()) })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    await page.findByText('Read the translation aloud.');
    await userEvent.click(page.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    await page.findByText(note);
    await expect(row().getByText(m.library_visibility_private())).toBeVisible();
  },
};

export const KeepPrivateFilter: Story = {
  ...HeaderFinder,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const name = [m.favorites_heading(), m.favorites_filter_loaded(), m.favorites_filter_note()].join(' · ');
    const field = () => canvas.getByRole('searchbox', { name });
    const scope = () => canvas.getByRole('button', { name: m.header_search_remove_scope({ scope: m.sort_page() }) });
    await canvas.findByText('Compare the earlier translation.');
    await userEvent.type(field(), 'translation{Enter}');
    await waitFor(() => expect(canvas.queryByText('Kokoro')).toBeNull());
    await expect(canvas.getByText('Compare the earlier translation.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    await expect((await canvas.findByText('Read the translation aloud.')).closest('li')).toHaveFocus();
    await expect(field()).toHaveValue('translation');
    await expect(canvas.queryByText('Compare the earlier translation.')).toBeNull();
    const kindName = (choice: string) => [m.favorites_filter_kind(), choice].join(' · ');
    await userEvent.click(canvas.getByRole('button', { name: kindName(m.favorites_filter_all()) }));
    const kinds = await within(canvasElement.ownerDocument.body).findByRole('button', { name: m.favorites_pages() });
    await userEvent.click(kinds);
    await waitFor(() => expect(kinds).not.toBeVisible());
    const searchInput = field();
    const removeScope = scope();
    await userEvent.click(
      within(canvas.getByText('Read the translation aloud.').closest('li')!).getByRole('button', {
        name: (name) => name.startsWith(m.library_copy_more_actions()),
      }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: m.favorites_edit_note() }));
    await expect(searchInput).toBeDisabled();
    await expect(removeScope).toBeDisabled();
    await userEvent.click(await body.findByRole('button', { name: m.action_cancel() }));
    await body.findByRole('button', { name: m.favorites_edit_note() });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(field()).toBeEnabled());
    const { router } = finder!;
    const { history } = router;
    const origin = history.location.href;
    await expect(JSON.stringify(history.location)).not.toContain('translation');
    await userEvent.clear(field());
    await userEvent.type(field(), 'unsubmitted');
    await userEvent.click(scope());
    const global = await canvas.findByRole('combobox', { name: m.search_label() });
    await expect(global).toHaveFocus();
    await expect(global).toHaveValue('');
    await userEvent.type(global, 'Atlas{Enter}');
    await waitFor(() => expect(router.state.resolvedLocation?.publicHref.split('?')[0]).toBe(`/${getLocale()}/search`));
    await expect(router.state.resolvedLocation?.search).toMatchObject({ q: 'Atlas' });
    await expect(JSON.stringify(history.location)).not.toMatch(/translation|unsubmitted/);
    history.back();
    await canvas.findByText('Read the translation aloud.');
    await expect(history.location.href).toBe(origin);
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_window_number({ page: 1 }) })).toBeEnabled());
    await expect(field()).toHaveValue('translation');
    await expect(canvas.getByRole('button', { name: kindName(m.favorites_pages()) })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    await expect(await canvas.findByText(m.favorites_filter_none({ total: 20 }))).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.notes_filter_clear({ label: m.favorites_pages() }) }));
    await expect(field()).toHaveValue('translation');
    await expect(canvas.getByText('Compare the earlier translation.')).toBeVisible();
  },
};

export const PrivateList: Story = {};

export const RetryNoteSave: Story = { args: { failFirstNote: true } };

export const ManagePrivateNote: Story = {
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const discussion = await canvas.findByRole('link', { name: 'Reading Field Notes' });
    const post = canvas.getByRole('link', { name: /^Mira Okabe/ });
    await expect(discussion).toHaveAttribute('href', `/${getLocale()}/threads/discussion-1/reading-field-notes`);
    await expect(post).toHaveAttribute(
      'href',
      `/${getLocale()}/threads/discussion-1/reading-field-notes?post=post-2#post-post-2`,
    );
    const list = within(canvas.getByRole('list'));
    const search = canvas.getByRole('searchbox', { name: m.favorites_filter_note() });
    await userEvent.type(search, 'field');
    await expect(list.getAllByRole('link')).toHaveLength(3);
    await userEvent.clear(search);
    await userEvent.type(search, 'jonas');
    await expect(list.getByRole('link')).toHaveAttribute('href', expect.stringContaining('?post=post-3#post-post-3'));
    await userEvent.clear(search);
    await userEvent.type(search, 'review');
    await expect(canvas.getByText('Review my notes next week.')).toBeVisible();
    await expect(list.queryByRole('link')).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, 'unmatched');
    await expect(canvas.getByRole('status')).toHaveTextContent(m.favorites_filter_none({ total: entries.length }));
    await userEvent.click(canvas.getByRole('button', { name: m.header_search_clear() }));
    await expect(search).toHaveFocus();
    const rows = canvas.getAllByRole('listitem');
    const unavailable = rows[3]!;
    const ownEntry = within(unavailable);
    await expect(ownEntry.getByText(m.favorites_content_unavailable())).toBeVisible();
    await expect(ownEntry.queryByRole('link')).toBeNull();
    await expect(ownEntry.getByText('Review my notes next week.')).toBeVisible();

    const actions = () =>
      ownEntry.getByRole('button', { name: (name) => name.startsWith(m.library_copy_more_actions()) });
    await expect(ownEntry.queryByRole('button', { name: m.favorites_remove() })).toBeNull();
    await userEvent.click(actions());
    const edit = ownEntry.getByRole('button', { name: m.favorites_edit_note() });
    await userEvent.click(edit);
    const note = await ownEntry.findByRole('textbox', { name: m.favorites_private_note() });
    await expect(note).toHaveValue('Review my notes next week.');
    await userEvent.clear(note);
    await userEvent.type(note, 'Keep for my next visit.');
    await userEvent.click(ownEntry.getByRole('button', { name: m.favorites_save_note() }));
    await waitFor(() => expect(edit).toHaveFocus());
    await expect(note).not.toBeInTheDocument();
    await expect(edit).toHaveAttribute('aria-expanded', 'false');
    await expect(ownEntry.getByText('Keep for my next visit.')).toBeVisible();
    await expect(ownEntry.queryByRole('link')).toBeNull();
    await userEvent.keyboard('{Enter}');
    const reopened = await ownEntry.findByRole('textbox', { name: m.favorites_private_note() });
    await expect(reopened).toHaveValue('Keep for my next visit.');
    await userEvent.clear(reopened);
    await userEvent.click(ownEntry.getByRole('button', { name: m.action_cancel() }));
    await expect(edit).toHaveFocus();
    await expect(reopened).not.toBeInTheDocument();
    await expect(ownEntry.getByText('Keep for my next visit.')).toBeVisible();

    await userEvent.click(ownEntry.getByRole('button', { name: m.favorites_move_first() }));
    await expect(canvas.getAllByRole('listitem')[0]).toBe(unavailable);
    const sort = () => canvas.getByRole('button', { name: (name) => name.startsWith(m.favorites_sort()) });
    await chooseSortOption(sort(), m.library_sort_created());
    await expect(sort()).toHaveAccessibleName(
      `${m.favorites_sort()} ${m.library_sort_created()} ${m.favorites_order_newest()}`,
    );
    await expect(within(canvas.getAllByRole('listitem')[0]!).getByRole('link')).toHaveAttribute(
      'href',
      post.getAttribute('href'),
    );
    await userEvent.click(actions());
    await userEvent.click(ownEntry.getByRole('button', { name: m.favorites_remove() }));
    await userEvent.click(ownEntry.getByRole('button', { name: m.rw_personal_undo() }));
    await expect(ownEntry.getByRole('button', { name: m.favorites_remove() })).toHaveFocus();
    await expect(ownEntry.getByText('Keep for my next visit.')).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(ownEntry.getByRole('button', { name: m.rw_personal_confirm() }));
    await expect(canvas.queryByText('Keep for my next visit.')).toBeNull();
  },
};

export const Empty: Story = {
  args: { empty: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: (name) => name.startsWith(m.favorites_sort()) })).toBeNull();
    await expect(canvas.queryByRole('searchbox')).toBeNull();
    await expect(await canvas.findByRole('link', { name: m.board_directory_discussion() })).toHaveAttribute(
      'href',
      `/${getLocale()}/discussions`,
    );
  },
};

export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/How did the annotated edition/)).toBeVisible();
    await expect(within(canvas.getByRole('list')).queryByRole('button')).toBeNull();
    const sort = () => canvas.getByRole('button', { name: (name) => name.startsWith(m.favorites_sort()) });
    await chooseSortOption(sort(), m.library_sort_created());
    await chooseSortOption(sort(), m.favorites_order_oldest());
    await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(3);
    await expect(canvas.getAllByRole('listitem')[0]).toHaveTextContent(m.favorites_content_unavailable());
  },
};

export const Closed: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory path="/favorites?sort=newest" visitor="Signed In" credentialMode="session" />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: m.platform_closed_heading() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: (name) => name.startsWith(m.favorites_sort()) })).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: m.favorites_private_note() })).toBeNull();
  },
};

function CollectionPicker() {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState(() => new Map<string, 'private' | 'public'>());
  return (
    <PatternStory path="/collections/reading" visitor="Signed In">
      <SavedPagesContext.Provider
        value={{
          destinations: [
            { id: 'club-autumn', visibility: 'public', title: 'Reading group' },
            { id: 'club-spring', visibility: 'private', title: 'Reading group' },
            { id: '019bf342-0100-7777-8eee-29ab441298aa', visibility: 'private', title: 'Book club' },
            { id: '019bf342-0100-7777-8eee-29ab441298ab', visibility: 'private', title: 'Book club' },
            {
              id: 'editions',
              visibility: 'unlisted',
              title: 'Translation notes and annotated editions for the winter reading seminar',
            },
          ],
          add: () => {},
          saved,
          change: (key, audience) =>
            setSaved((previous) => {
              const next = new Map(previous);
              if (audience) next.set(key, audience);
              else next.delete(key);
              return next;
            }),
        }}
      >
        <Toaster>
          <Button ref={trigger} onClick={() => setOpen(true)}>
            {m.favorites_save_to()}
          </Button>
          <SaveDialog
            open={open}
            triggerRef={trigger}
            onOpenChange={setOpen}
            current={() => true}
            target={{ family: 'subject', subjectOwner: 'library', id: 'reading' }}
          />
        </Toaster>
      </SavedPagesContext.Provider>
    </PatternStory>
  );
}

export const AddToCollection: Story = { render: () => <CollectionPicker /> };
