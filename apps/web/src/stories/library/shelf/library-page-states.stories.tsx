import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  knowledgeCreateSubject,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';
import { subjectHref } from '../../../subject/subject-href';
import { bookShelfState } from '../../support/book-shelf';
import { chooseSelectValue } from '../../support/select-option';
import { chooseSortOption } from '../../support/sort-option';
import { prepareFirstLibrary } from './first-library';
import {
  markedParagraph,
  passageScenario,
  preparePassageDirectory,
} from '../../../kernel/fake/library-passage-directory';
import { libraryShortcuts, phoneLibrary, privateCollectionHref } from '../navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  chapterReaderId,
  prepareEditionChapters,
  prepareLibraryChapter,
} from '../../../kernel/fake/library-checkpoint-story';
import { memberShelfFixture } from '../../../kernel/fake/library-member-fixture';
import { atlasEditions, book, bookSubjectMap, bookSummary } from '../../../kernel/fixtures/book-showcase';
import { releaseStoryChapter, releaseStoryChapterTitle } from '../../../kernel/fake/hosted-book-release-story';
import { prepareIndependentSession, setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryEntriesStoryMode, setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, libraryHeadingReady, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Library/Shelf/Bookmarks and availability',
  id: 'pages-library-personal-library',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'selling',
      'purchases',
      'agent_verification',
      'personal_library',
      'reading_progress',
      'library_continue.list',
      'collections',
    ],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function render(mode: Parameters<typeof setLibraryEntriesStoryMode>[0], continueSize = 6) {
  if (mode !== 'empty') setLibraryEntriesStoryMode(mode);
  setContinueStorySize(continueSize);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return (
    <PageStory
      {...(mode === 'empty' ? { prepareFixture: prepareFirstLibrary } : {})}
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={pagePaths['library-entries']}
    />
  );
}

export const Empty: Story = {
  render: () => render('empty', 0),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(await main.findByRole('heading', { name: m.library_empty_title(), level: 3 })).toBeVisible();
    await expect(main.getByText(m.library_summary_first_use_guidance())).toBeVisible();
    await expect(main.queryByText(m.library_sort_denied())).toBeNull();
    await expect(main.queryByRole('link', { name: m.library_entries_first_page() })).toBeNull();
    await expect(main.queryByRole('heading', { name: m.library_progress_index_list_heading() })).toBeNull();
    await expect(main.getByRole('link', { name: m.library_browse() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue`,
    );
  },
};

export const FirstSave: Story = {
  name: 'Browse, save a work and return to Library',
  render: () => render('empty', 0),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const main = () => within(canvas.getByRole('main'));
    const browse = await main().findByRole('link', { name: m.library_browse() });
    browse.focus();
    await userEvent.keyboard('{Enter}');
    const locale = getLocale();
    const book = classicBooks.find((work) => work.key === 'war-and-peace')!;
    const title = classicSummary(book.id, locale).label.value;
    await canvas.findByRole('heading', { name: m.wikidesk_title() });
    const href = subjectHref({ id: book.id, label: title }, locale).href;
    const work = await waitFor(() => {
      const link = context.canvasElement.querySelector<HTMLAnchorElement>(`main a[href="${href}"]`);
      if (!link) throw new globalThis.Error('The catalogue did not expose the selected book');
      return link;
    });
    await expect(work).toHaveAccessibleName(title);
    work.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: title });
    const trigger = await bookShelfState(context);
    await expect(trigger).toHaveTextContent(m.library_subject_add());
    const planned = recordedBookState('planned')!;
    await chooseSelectValue(trigger, planned);
    const open = await canvas.findByRole('link', { name: m.library_history_open_library() });
    const receipt = within(open.closest<HTMLElement>('[data-slot="book-library-save-result"]')!).getByRole('status');
    const status = canvas
      .getByRole('combobox', { name: m.library_subject_entry() })
      .querySelector('[data-library-entry-state]')!.textContent!;
    await expect(receipt).toHaveTextContent(m.library_subject_state_saved({ state: status }));
    await expect(receipt).toHaveTextContent(m.library_visibility_private());
    await expect(open).toHaveAttribute('href', `/${locale}/library`);
    open.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: m.library_heading(), level: 1 });
    await waitFor(() => {
      const shelf = canvas.getByRole('main');
      expect(within(shelf).getByRole('link', { name: title })).toHaveAttribute('href', `${href}?open=read`);
      expect(shelf.querySelector(`[data-shelf-entry-status="${planned}"]`)).toHaveTextContent(
        m.library_visibility_private(),
      );
    });
    await expect(main().queryByRole('heading', { name: m.library_empty_title() })).toBeNull();
    await expect(main().queryByRole('heading', { name: m.library_progress_index_list_heading() })).toBeNull();
    await expect(main().getByRole('button', { name: m.library_view() })).toBeVisible();
    await chooseSortOption(
      main().getByRole('button', { name: (name) => name.startsWith(m.library_sort_by()) }),
      m.library_sort_created(),
    );
    const committed = await main().findByRole('button', {
      name: [m.library_sort_by(), m.library_sort_created(), m.library_sort_newest()].join(' '),
    });
    await waitFor(() => expect(committed).toHaveFocus());
  },
};

export const SingleWork: Story = {
  name: 'Return to one tracked work',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareSingleWork}
    />
  ),
};

function prepareSingleWork() {
  setLibraryMemberStoryState('first-use');
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  const { id } = classicBooks.find((work) => work.key === 'war-and-peace')!;
  const date = '2026-10-20T12:00:00Z';
  memberShelfFixture.acceptFirstSave(id, {
    subjectId: id,
    subject: classicSummary(id, getLocale()),
    incarnationId: crypto.randomUUID(),
    audience: 'private',
    state: recordedBookState('planned')!,
    revision: 1,
    createdAt: date,
    updatedAt: date,
    lastActivityAt: date,
    finishedAt: null,
    activeProgressSession: null,
  });
  return () => {
    setContinueStorySize(6);
    memberShelfFixture.select(null);
  };
}

export const EmptyWithCollectionRetry: Story = {
  name: 'Empty shelf, recover Collections independently',
  render: () => {
    setLibraryMemberStoryState('first-use');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ collectionsUnavailable: true, collectionCount: 0 });
    return (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path={pagePaths['library-entries']}
      />
    );
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    const title = await main.findByRole('heading', { name: m.library_empty_title(), level: 3 });
    const retry = await main.findByRole('button', { name: m.library_collections_retry() });
    await expect(retry).toHaveAccessibleDescription(m.library_collections_unavailable());
    await expect(main.getByRole('link', { name: m.library_browse() })).toBeVisible();
    setLibraryNavigationStoryState({ collectionCount: 0 });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(retry).not.toBeInTheDocument());
    await expect(main.getByRole('heading', { name: m.library_heading(), level: 1 })).toHaveFocus();
    await expect(title).toBeVisible();
    await expect(main.queryByText(m.library_collections_unavailable())).toBeNull();
    await expect(context.canvasElement.querySelector('[data-library-navigation]')).toHaveAttribute(
      'data-collections-state',
      'loaded',
    );
  },
};

function bookmarks(path: string, prepare: () => () => void = preparePassageDirectory, reader = chapterReaderId) {
  setLibraryMemberStoryState('first-use');
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return (
    <PageStory
      visitor="Signed In"
      accountId={reader}
      credentialMode="session"
      path={path}
      prepareFixture={() => {
        const release = prepareStoryServerRequests();
        const dispose = prepare();
        return () => {
          dispose();
          release();
        };
      }}
    />
  );
}

export const AccountBookmarks: Story = { render: () => bookmarks('/library') };

export const StudyCards: Story = { render: () => bookmarks('/library/continue?section=bookmarks') };

export const ReadingMemo: Story = {
  parameters: {
    admitted: [
      ...meta.parameters.admitted,
      ...knowledgeCreateAdmission,
      'knowledge_notebook.metadata',
      'knowledge_memo.search',
      'knowledge_memo.create',
      'knowledge_memo.list',
      'knowledge_memo.read',
      'knowledge_memo.revise',
    ],
    docs: {
      description: {
        story:
          'Choose two bookmarks and include just one comment. Save a private memo, open it in Notes and use Write in a notebook to build a page with both chapter links.',
      },
    },
  },
  render: () =>
    bookmarks(
      '/library/continue?section=bookmarks',
      () => {
        const directory = preparePassageDirectory(knowledgeCreateAccount);
        const memos = prepareMemos('recent');
        const notebooks = prepareNotebookDirectory();
        const writing = prepareKnowledgeCreateFixture(true, knowledgeCreateSubject.id);
        return () => {
          writing();
          notebooks();
          memos();
          directory();
        };
      },
      knowledgeCreateAccount,
    ),
};

export const NoAccountBookmarks: Story = {
  render: () =>
    bookmarks('/library/continue?section=bookmarks', () => {
      const dispose = preparePassageDirectory();
      passageScenario().empty = true;
      return dispose;
    }),
};

export const RemoveWithdrawnBookmark: Story = {
  name: 'Remove one of two named bookmarks after withdrawal and retry a lost reply',
  render: () =>
    bookmarks('/library/continue?section=bookmarks', () => {
      const dispose = preparePassageDirectory();
      const scenario = passageScenario();
      scenario.withdrawn = true;
      scenario.sameName = true;
      scenario.interruptRemoval = true;
      return dispose;
    }),
};

export const TranslationWithdrawn: Story = {
  render: () =>
    bookmarks('/library/continue?section=bookmarks', () => {
      const dispose = preparePassageDirectory();
      passageScenario().translationWithdrawn = true;
      return dispose;
    }),
};

export const ComparePassages: Story = {
  ...StudyCards,
  name: 'Compare across bookmark pages and recover a missing passage',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await libraryHeadingReady(context, m.library_continue);
    const canvas = within(context.canvasElement);
    const fixture = passageScenario();
    const button = (name: string | RegExp) => canvas.findByRole('button', { name });
    await userEvent.click(await button(/^The clock/));
    await userEvent.click(await button(m.library_passage_parallel_add()));
    const comparison = () => within(canvas.getByRole('region', { name: m.library_passage_parallel_title() }));
    await expect(await comparison().findByText(/He slipped the key/)).toBeVisible();
    await userEvent.click(
      await button(
        [m.search_window_next(), m.library_window_number({ page: 2 }), m.book_reader_bookmarks()].join(' · '),
      ),
    );
    await userEvent.click((await canvas.findAllByRole('button', { name: /^The key/ }))[1]!);
    await userEvent.click(await button(m.library_passage_parallel_add()));
    const side = () => within(comparison().getByRole('article', { name: 'B' }));
    await expect(await side().findByText(markedParagraph)).toBeVisible();
    await userEvent.click(side().getByRole('button', { name: m.library_pair_open() }));
    await waitFor(() => expect(context.canvasElement.ownerDocument.activeElement).toHaveTextContent(markedParagraph));
    fixture.removed = true;
    await userEvent.click(await canvas.findByRole('link', { name: m.library_passage_back() }));
    await expect(await canvas.findByText(m.library_passage_missing())).toBeVisible();
    expect(comparison().queryByText(markedParagraph)).toBeNull();
    await expect(await comparison().findByText(/He slipped the key/)).toBeVisible();
    fixture.removed = false;
    await userEvent.click(side().getByRole('button', { name: m.library_progress_retry() }));
    await expect(await side().findByText(markedParagraph)).toBeVisible();
  },
};

export const OpenEarlierPassage: Story = {
  ...AccountBookmarks,
  name: 'Compare matching bookmark names, open the earlier release and return to the second page',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    const fixture = passageScenario();
    const label = m.book_reader_bookmarks();
    const button = (name: string | RegExp) => canvas.findByRole('button', { name });
    const jump = () => button(m.library_passage_open());
    let shortcuts = canvas;
    if (phoneLibrary()) {
      const name = m.library_shelf_organize();
      await userEvent.click(await button(name));
      const sheet = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', { name });
      await waitFor(() => expect(sheet).toBeVisible());
      shortcuts = within(sheet);
    }
    await userEvent.click(await shortcuts.findByRole('link', { name: label }));
    await userEvent.click(
      await button([m.search_window_next(), m.library_window_number({ page: 2 }), label].join(' · ')),
    );
    const names = () => canvas.findAllByRole('button', { name: /^The key/ });
    const [first, second] = await names();
    expect(fixture.reads).toBe(0);
    await userEvent.click(first!);
    await expect(await canvas.findByText('The locksmith')).toBeVisible();
    await userEvent.click(second!);
    await expect(await canvas.findByText('The last boat')).toBeVisible();
    await expect(canvas.getByText('A Key to the Station')).toBeVisible();
    expect(fixture.bodies).toEqual([]);
    await userEvent.click(await jump());
    await waitFor(() => expect(context.canvasElement.ownerDocument.activeElement).toHaveTextContent(markedParagraph));
    expect(fixture.reads).toBe(3);
    expect(new Set(fixture.bodies)).toEqual(new Set([fixture.savedRelease]));
    const returnToBookmark = async () => {
      await userEvent.click(await canvas.findByRole('link', { name: m.library_passage_back() }));
      const bookmark = (await names())[1]!;
      await waitFor(() => expect(bookmark).toHaveFocus());
      return bookmark;
    };
    const original = await returnToBookmark();
    const count = fixture.bodies.length;
    await userEvent.click(original);
    const reopen = await jump();
    // Library rechecks the bookmark successfully, then Reader loses access to the chapter.
    fixture.metadataBeforeWithdrawal = 1;
    await userEvent.click(reopen);
    await expect(await canvas.findByText(m.book_reader_denied())).toBeVisible();
    expect(canvas.queryByText(markedParagraph)).toBeNull();
    const returned = await returnToBookmark();
    delete fixture.metadataBeforeWithdrawal;
    await userEvent.click(returned);
    const open = await jump();
    fixture.withdrawn = true;
    await userEvent.click(open);
    await expect(await canvas.findByText(m.library_passage_notebook_target_unavailable())).toBeVisible();
    expect(canvas.queryByText('The last boat')).toBeNull();
    fixture.withdrawn = false;
    await userEvent.click(returned);
    const again = await jump();
    fixture.removed = true;
    await userEvent.click(again);
    await expect(await canvas.findByText(m.library_passage_missing())).toBeVisible();
    expect(fixture.bodies).toHaveLength(count);
    fixture.denied = true;
    await userEvent.click((await names())[0]!);
    await expect(await canvas.findByText(m.library_passage_denied())).toBeVisible();
    expect(canvas.queryAllByRole('button', { name: /^The key/ })).toHaveLength(0);
  },
};

export const ChapterWithoutEntries: Story = {
  name: 'Resume a saved chapter without tracked entries or sessions',
  render: () => {
    setLibraryMemberStoryState('first-use');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
    return (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path="/library"
        prepareFixture={prepareLibraryChapter}
      />
    );
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    const chapter = await main.findByRole('link', { name: new RegExp(releaseStoryChapterTitle) });
    const { address } = await releaseStoryChapter('earlier');
    const url = new URL(chapter.getAttribute('href')!, window.location.origin);
    expect(url.pathname).toBe(`/${getLocale()}/books/${address.publication.id}/read`);
    expect(url.searchParams.get('release')).toBe(address.publication.releaseRevisionId);
    expect(url.searchParams.get('bodyLanguage')).toBe('fr');
    expect(url.searchParams.get('occurrence')).toBe(address.selection.occurrenceId);
    await expect(await main.findByText(m.library_shelf_no_entries())).toBeVisible();
    expect(main.queryByRole('heading', { name: m.library_empty_title() })).toBeNull();
    expect(main.queryByText(m.library_continue_empty())).toBeNull();
  },
};

function prepareEditionShelf() {
  setLibraryMemberStoryState('first-use');
  setContinueStorySize('unavailable');
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  const release = prepareEditionChapters();
  const editions = atlasEditions.slice(0, 2).map(({ id, description }) => {
    const original = bookSubjectMap.get(id)!;
    const item = { ...original, labels: { en: book.label }, descriptions: { en: description } };
    bookSubjectMap.set(id, item);
    const date = '2026-10-20T12:00:00Z';
    memberShelfFixture.acceptFirstSave(id, {
      subjectId: id,
      subject: { ...bookSummary(id), cover: null },
      incarnationId: crypto.randomUUID(),
      audience: 'private',
      state: recordedBookState('planned')!,
      revision: 1,
      createdAt: date,
      updatedAt: date,
      lastActivityAt: date,
      finishedAt: null,
      activeProgressSession: null,
    });
    return { item, original };
  });
  return () => {
    setContinueStorySize(6);
    for (const { item, original } of editions)
      if (bookSubjectMap.get(item.id) === item) bookSubjectMap.set(item.id, original);
    memberShelfFixture.select(null);
    release();
  };
}

export const SavedEditionDuringOutage: Story = {
  name: 'Resume a saved paragraph while works in progress are unavailable',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library"
      prepareFixture={prepareEditionShelf}
    />
  ),
  play: async ({ canvas }) => {
    const selected = { name: /The Atlas of Borrowed Days.*Bunko edition.*帰港/ };
    const chapter = await canvas.findByRole('link', selected);
    const href = chapter.getAttribute('href')!;
    expect(new URL(href, window.location.origin).searchParams.get('subject')).toBe(atlasEditions[1].id);
    const progress = within(await canvas.findByRole('region', { name: m.library_progress_index_list_heading() }));
    const retry = await progress.findByRole('button', { name: m.library_follow_retry() });
    await expect(retry).toHaveAccessibleDescription(m.library_continue_unavailable());
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(progress.getByRole('button', { name: m.library_follow_retry() })).toHaveFocus());
    await expect(progress.getByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
    await expect(chapter).toBeVisible();
    chapter.focus();
    await userEvent.keyboard('{Enter}');
    const passage = await canvas.findByText(/^鍵は店の扉/, { selector: '[data-block-id]' });
    const opening = canvas.getByText(/^十年ぶり/, { selector: '[data-block-id]' });
    await waitFor(() => {
      // A tall viewport can reach the end before the saved paragraph reaches the reading edge.
      if (Math.ceil(window.scrollY + window.innerHeight) < document.documentElement.scrollHeight)
        expect(opening.getBoundingClientRect().bottom).toBeLessThan(0);
      const top = passage.getBoundingClientRect().top;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(window.innerHeight);
    });
    await userEvent.click(await canvas.findByRole('link', { name: m.library_hosted_return_shelf() }));
    const returned = await canvas.findByRole('link', selected);
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(returned).toHaveAttribute('href', href);
    // Leave the failed section visible. The reader's next retry can now recover to an empty result.
    setContinueStorySize(0);
  },
};

export const ContinuePresent: Story = {
  name: 'Independent progress without tracked entries',
  render: () => {
    setLibraryMemberStoryState('first-use');
    setContinueStorySize(0);
    return (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path="/library"
        prepareFixture={prepareIndependentSession}
      />
    );
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.library_progress_index_list_heading() })).toBeVisible();
    const progressLink = (await canvas.findAllByRole('link')).find((link) =>
      link.getAttribute('href')?.startsWith(`/${getLocale()}/library/progress/`),
    );
    expect(progressLink).toBeDefined();
  },
};

export const LongContent: Story = {
  render: () => render('long'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(context.canvasElement).getByRole('main');
    await expect(await within(main).findByRole('heading', { name: 'Library story entry 1' })).toBeVisible();
    await expect(await within(main).findByRole('heading', { name: 'Library story entry 12' })).toBeVisible();
  },
};

export const Unavailable: Story = {
  render: () => render('unavailable'),
  play: pageReady,
};

export const Error: Story = {
  render: () => render('error'),
  play: pageReady,
};

export const PinsUnavailable: Story = {
  render: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({ pinCount: 0, failPins: true, builtins: 'none', collectionCount: 0 });
    return <PageStory visitor="Signed In" path={pagePaths['library-entries']} />;
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_pin_read_failed(), { exact: true })).toBeVisible();
    expect(canvas.getAllByText(m.library_pin_read_failed(), { exact: true })).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: m.library_pin_actions() })).toBeNull();
  },
};

export const EverythingAndLiked: Story = {
  render: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'everything-liked', collectionCount: 0 });
    return <PageStory visitor="Signed In" path={pagePaths['library-entries']} />;
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries());
    await expect(await within(main).findByRole('link', { name: m.library_dynamic_everything() })).toHaveAttribute(
      'href',
      privateCollectionHref('story-builtin-everything'),
    );
    await expect(within(main).getByRole('link', { name: m.library_dynamic_liked() })).toHaveAttribute(
      'href',
      privateCollectionHref('story-builtin-liked'),
    );
  },
};

export const PinnedCollections: Story = {
  render: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(6);
    setLibraryNavigationStoryState({ pinCount: 3, builtins: 'everything', collectionCount: 0 });
    return <PageStory visitor="Signed In" path={pagePaths['library-entries']} />;
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    await expect(
      await within(await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries())).findByText(
        m.library_pin_pinned_section(),
        { exact: true },
      ),
    ).toBeVisible();
  },
};

export const PersonalScoreOrder: Story = {
  render: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
    return (
      <PageStory
        visitor="Signed In"
        path={`${pagePaths['library-entries']}?orderBy=personalScore&direction=asc&layout=table`}
      />
    );
  },
  play: async (context) => {
    await libraryHeadingReady(context, m.library_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    const order = await main.findByRole('button', {
      name: [m.library_sort_by(), m.library_score_order(), m.library_score_lowest()].join(' '),
    });
    await userEvent.click(order);
    const selected = await within(document.body).findByRole('menuitemradio', { name: m.library_score_order() });
    await expect(selected).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(order).toHaveFocus());
  },
};
