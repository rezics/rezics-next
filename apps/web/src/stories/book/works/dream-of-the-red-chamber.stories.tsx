import type { PageStoryContext } from '../../page';
import { ReadingLayoutContext, type ReadingLayout } from '../../../books/reader/reading-layout';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { openReaderPanel } from '../../support/reader-panel';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { chamberRealm, holdClassicBookReviewPage } from '../../../kernel/fake/classic-books';
import { chamberReviewExamples } from '../../../kernel/fake/book-review-fixtures';
import { catalogueStressId } from '../../../kernel/fixtures/book-catalogue-stress';
import { classicBook, classicFixtureId, classicSummary } from '../../../kernel/fixtures/classic-books';
import { getLocale } from '../../../paraglide/runtime.js';
import { languageName } from '../../../subject/language';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import { toggleSubjectDisclosure } from '../../subjects/open-view';
import { chooseSelectOptionByName, chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { bookShelfState } from '../../support/book-shelf';
import { ClassicBookStory, classicBookReady, frontPageClassic } from '../../support/classic-book-story';

import { revealRows } from '../../support/book-catalogue-story';
import { atView, openBookDetails, visit } from '../../support/book-showcase-story';

const openingReview = 'A family seen from inside its household';
const openingTail = /The household looks different when the poems lead the way/;
const reviewActions = ['content_favorite.states', 'content_favorite.save', 'content_favorite.remove'];

const meta = {
  title: 'Book/Works/Dream of the Red Chamber',
  id: 'book-works-dream-of-the-red-chamber',
  parameters: {
    layout: 'fullscreen',
    admitted: [...defaultStoryAdmissions, ...reviewActions],
    reportPreview: true,
    docs: {
      description: {
        component:
          'A complete Book visit with multilingual reading, personal library controls, 120 chapters, sourced characters and a paged set of original community reviews.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const OpenSavedBook: Story = {
  name: 'Reader · Open the saved book',
  render: () => <ClassicBookStory query="open=read" />,
};

function readSample(read: number, layout: Partial<ReadingLayout>) {
  return () => (
    <ReadingLayoutContext value={layout}>
      <ClassicBookStory read={read} />
    </ReadingLayoutContext>
  );
}

export const ContinuousScroll: Story = {
  name: 'Reader · Continuous scroll',
  render: readSample(2, { mode: 'scroll' }),
};
export const PageTurns: Story = { name: 'Reader · Page turns', render: readSample(2, { mode: 'paged' }) };
export const TwoPages: Story = { name: 'Reader · Two pages', render: readSample(2, { mode: 'paged', columns: 2 }) };
export const AcrossChapters: Story = {
  name: 'Reader · Consecutive short chapters',
  render: readSample(65, { mode: 'scroll' }),
};
export const IllustratedChapter: Story = {
  name: 'Reader · Verse and illustration',
  render: readSample(3, { mode: 'paged' }),
};
export const LongChapter: Story = { name: 'Reader · 50,000 characters', render: readSample(91, { mode: 'scroll' }) };
export const LastChapter: Story = { name: 'Reader · End of the book', render: readSample(120, { mode: 'paged' }) };
export const PhoneReading: Story = {
  name: 'Reader · Phone',
  render: readSample(2, { mode: 'scroll' }),
  globals: { viewport: { value: 'phone390', isRotated: false } },
};
export const ReadingSettings: Story = {
  name: 'Reader · Appearance',
  render: readSample(2, { mode: 'scroll' }),
  play: async ({ canvasElement }) => {
    await openReaderPanel(canvasElement, 'book-display-settings');
  },
};
export const ReadingTools: Story = {
  name: 'Reader · Tools',
  render: readSample(2, { mode: 'scroll' }),
  play: async ({ canvasElement }) => {
    const tools = await openReaderPanel(canvasElement, 'chapter-tools');
    await expect(within(tools).getByRole('button', { name: m.book_reader_chapter_comments() })).toBeVisible();
  },
};
export const ReadingBookmarks: Story = {
  name: 'Reader · Bookmarks',
  render: readSample(2, { mode: 'scroll' }),
  play: async ({ canvasElement }) => {
    await openReaderPanel(canvasElement, 'checkpoint-panel');
  },
};
export const ReadingContents: Story = {
  name: 'Reader · Chapter drawer',
  render: readSample(2, { mode: 'scroll' }),
  play: async ({ canvasElement }) => {
    await openReaderPanel(canvasElement, 'chapter-outline');
  },
};

export const LocateContents: Story = {
  name: 'Open the table of contents from the shelf',
  render: () => <ClassicBookStory view="contents" fragment="book-contents" />,
};

let readingVisit: PageStoryContext | undefined;
function keepVisit(visit: PageStoryContext) {
  readingVisit = visit;
  return () => {
    if (readingVisit === visit) readingVisit = undefined;
  };
}

export const ReadAgain: Story = {
  name: 'Interaction · return to a chapter without saving it',
  tags: ['!dev', 'interaction'],
  render: () => (
    <ReadingLayoutContext value={{ mode: 'scroll' }}>
      <ClassicBookStory member={false} onReady={keepVisit} />
    </ReadingLayoutContext>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const read = () => canvas.findByRole('link', { name: m.book_subject_read() });
    const original = (await read()).getAttribute('href')!;
    await userEvent.click(await read());
    await canvas.findByRole('article');
    const steps = canvasElement.querySelector<HTMLElement>('[data-slot="chapter-steps"]')!;
    const next = await within(steps).findByRole('link', { name: (name) => name.startsWith(m.book_reader_next()) });
    next.focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    const active = () => canvasElement.querySelector<HTMLElement>('article[aria-labelledby]')!;
    await waitFor(() =>
      expect(active().querySelector('[data-block-id]')?.getAttribute('data-block-id')).toContain(
        catalogueStressId(34002),
      ),
    );
    const paragraph = active().querySelectorAll<HTMLElement>('p[data-block-id]')[16]!;
    const viewport = canvasElement.ownerDocument.defaultView!;
    viewport.scrollBy({ top: paragraph.getBoundingClientRect().top - 36, behavior: 'instant' });
    const returnToWork = async () => {
      const back = await canvas.findByRole('link', { name: m.publication_back() });
      back.focus({ preventScroll: true });
      await userEvent.keyboard('{Enter}');
      await expect(await read()).toHaveAttribute('href', original);
    };
    const restored = () =>
      waitFor(
        () => {
          const block = active().querySelector<HTMLElement>(`[data-block-id="${paragraph.dataset.blockId}"]`)!;
          expect(block.getBoundingClientRect().top).toBeGreaterThan(-100);
          expect(block.getBoundingClientRect().top).toBeLessThan(180);
        },
        { timeout: 5000 },
      );
    await returnToWork();
    await userEvent.click(await read());
    await restored();
    await returnToWork();
    if (!readingVisit) throw new Error('Missing the mounted reader');
    readingVisit.router.history.back();
    await restored();
    // The same public chapter selected explicitly still opens at its heading.
    await returnToWork();
    await readingVisit.router.navigate({ href: original });
    await waitFor(() =>
      expect(active().querySelector('[data-block-id]')?.getAttribute('data-block-id')).toContain(
        catalogueStressId(34001),
      ),
    );
  },
};

export const SignedOut: Story = {
  name: 'Book',
  render: () => <ClassicBookStory member={false} />,
  play: async (context) => {
    await classicBookReady(false)(context);
    const canvas = within(context.canvasElement);
    const start = await canvas.findByRole('link', { name: m.book_subject_read() });
    await expect(start).toHaveAttribute('href', expect.stringContaining(catalogueStressId(220201)));
    const invitation = within(await canvas.findByRole('region', { name: m.subject_book_ratings_authoring() }));
    const rate = await canvas.findByRole('link', { name: m.subject_book_rate_label() });
    const ratingLogin = new URL(rate.getAttribute('href')!, 'https://rezics.invalid');
    await expect(ratingLogin.pathname).toBe('/auth/sign-in');
    await expect(ratingLogin.searchParams.get('return_to')).toContain(classicBook(frontPageClassic).id);
    const link = await invitation.findByRole('link', { name: m.subject_book_review_write() });
    const signIn = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    await expect(signIn.pathname).toBe('/auth/sign-in');
    const composer = new URL(signIn.searchParams.get('return_to')!, signIn);
    const id = classicBook(frontPageClassic).id;
    await expect(composer.pathname).toBe(`/${getLocale()}/subjects/${id}/publish/${PAGE_GLOBAL_CONTEXT}/review`);
    const reviews = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const origin = new URL(composer.searchParams.get('returnTo')!, composer);
    await expect(origin.hash).toBe(`#${reviews.id}`);
    await expect(reviews.querySelector('[data-slot=community-entry]')).toBeNull();
  },
};

export const AuthorVisit: Story = {
  name: 'Visit the author and return to the book',
  tags: ['!dev', 'interaction'],
  parameters: { admitted: ['personal_library', 'collections', ...reviewActions] },
  render: () => <ClassicBookStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const work = classicBook(frontPageClassic);
    const author = classicSummary(work.author.id, getLocale()).label.value;
    const credit = (await canvas.findAllByRole('link', { name: author }))[0]!;
    const origin = new URL(credit.getAttribute('href')!, document.baseURI).searchParams.get('via')!;
    await userEvent.click(credit);
    await canvas.findByRole('heading', { name: author, level: 1 });
    const follow = await canvas.findByRole('button', { name: m.library_follow() });
    await expect(canvas.queryByRole('link', { name: m.subject_details() })).toBeNull();
    await userEvent.click(follow);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(dialog).toHaveTextContent(author);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(follow).toHaveFocus());
    const back = canvas.getByRole('link', { name: m.literary_visit_return() });
    await expect(back).toHaveAttribute('href', origin);
    await userEvent.click(back);
    await canvas.findByRole('heading', { name: classicSummary(work.id, getLocale()).label.value, level: 1 });
    await expect(await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() })).toBeVisible();
  },
};

export const Home: Story = {
  name: 'Continue reading',
  parameters: {
    admitted: ['personal_library', 'collections', ...reviewActions],
  },
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const invitation = within(await canvas.findByRole('region', { name: m.subject_book_ratings_authoring() }));
    const write = await invitation.findByRole('link', { name: m.subject_book_review_write() });
    await expect(write).toBeVisible();
    const composer = new URL(write.getAttribute('href')!, 'https://rezics.invalid');
    const id = classicBook(frontPageClassic).id;
    await expect(composer.pathname).toBe(`/${getLocale()}/subjects/${id}/publish/${PAGE_GLOBAL_CONTEXT}/review`);
    const rail = context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-primary-actions"]')!;
    const resume = await within(rail).findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const chapter = new URL(resume.getAttribute('href')!, document.baseURI);
    await expect(chapter.searchParams.get('occurrence')).toBe(catalogueStressId(220202));
    await expect(chapter.searchParams.get('subject')).toBe(id);
    await expect(await within(rail).findByRole('combobox', { name: m.library_subject_entry() })).toBeVisible();
    await expect(within(rail).getByRole('button', { name: m.library_subject_add_collection() })).toBeEnabled();
    await expect(within(rail).queryByRole('link', { name: m.library_progress_index_list_heading() })).toBeNull();
    await expect(await within(rail).findByRole('button', { name: m.subject_book_rate_label() })).toBeVisible();
    const menu = context.canvasElement.querySelector<HTMLElement>('[data-slot="book-more-actions"]')!;
    await expect(within(menu).getByRole('button', { name: m.report_more() })).toBeVisible();
    await expect(menu.closest('[data-slot="book-cover-rail"]')).toBeNull();
    await expect(menu.querySelector('[data-slot="resource-details"]')).toHaveAttribute(
      'data-details-label',
      m.subject_details(),
    );
    const discussion = canvas.getByRole('navigation', { name: m.subject_community_join() });
    await expect(discussion.querySelector('[data-slot="count"]')).toHaveTextContent('1');
    await expect(discussion.querySelector('[data-view="discussion"]')).toHaveAttribute(
      'href',
      expect.stringMatching(/\/discussion$/),
    );
    const questions = within(discussion).getByRole('link', { name: m.subject_questions() });
    await expect(questions).toHaveAttribute('data-view', 'questions');
    await expect(questions.closest('li')).not.toContainElement(discussion.querySelector('[data-view="discussion"]'));
    await expect(questions).toHaveAttribute('href', expect.stringMatching(/\/questions$/));
    const bar = context.canvasElement.querySelector<HTMLElement>('[data-slot="view-tabs"]')!;
    await expect(bar.querySelector('a[href$="/questions"]')).toBeNull();
    await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
    for (const link of bar.querySelectorAll('[role="tab"]')) {
      if (link.closest('details')) continue;
      await expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(bar.getBoundingClientRect().right + 1);
    }
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const origin = new URL(composer.searchParams.get('returnTo')!, composer);
    await expect(origin.hash).toBe(`#${community.id}`);
    const reviews = within(community);
    await expect(community.querySelector('[data-slot=community-entry-start]')).toBeNull();
    const articles = reviews.getAllByRole('article');
    await expect(articles).toHaveLength(3);
    const count = new Intl.NumberFormat(getLocale()).format(1 + chamberReviewExamples.length);
    await expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toHaveTextContent(
      m.subject_review_profile_reviews({ count }),
    );
    await expect(community.querySelector('[data-slot="book-review-window"]')).toHaveTextContent(
      m.subject_book_review_window({ first: '1', last: '3', count }),
    );
    await expect(community.querySelector('details[open]')).toBeNull();
    const first = within(articles[0]!);
    await expect(first.getByRole('link', { name: openingReview })).toBeVisible();
    await expect(first.getByText(m.home_card_expand(), { exact: true })).toBeVisible();
    await expect(first.getByRole('button', { name: `${m.report_more()}: ${openingReview}` })).toBeVisible();
    const more = reviews.getByRole('link', { name: m.subject_book_more_reviews() });
    await expect(articles.at(-1)!.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

export const BookReading: Story = {
  name: 'Interaction · book menu, chapters and saved place',
  tags: ['!dev', 'interaction'],
  parameters: { admitted: ['personal_library', 'collections', ...reviewActions] },
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const portal = within(context.canvasElement.ownerDocument.body);
    // Wait for the member’s saved place before opening the menu. The initial lead can remount.
    const resume = () => canvas.getByRole('link', { name: m.book_reader_checkpoint_resume() });
    await waitFor(() => expect(resume()).toBeVisible());
    const more = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="book-more-actions"]')!).getByRole('button', {
        name: m.report_more(),
      });
    more().focus();
    await userEvent.keyboard('{Enter}');
    const menu = await waitFor(() => {
      const footprint = portal.getByText(m.footprint_add(), { exact: true });
      expect(footprint).toBeVisible();
      expect(footprint.closest('a')).toHaveAttribute(
        'href',
        `/${getLocale()}/my/footprints?targetId=${classicBook(frontPageClassic).id}&add=true`,
      );
      const panel = footprint.closest<HTMLElement>('[role="menu"], [role="dialog"]')!;
      const actions = within(panel);
      expect(actions.getByText(m.library_follow_privately(), { exact: true })).toBeVisible();
      expect(actions.getByText(m.book_share_open(), { exact: true })).toBeVisible();
      return panel;
    });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(menu).not.toBeInTheDocument();
      expect(more()).toHaveFocus();
    });
    const destination = resume().getAttribute('href');
    await visit(context, 'contents');
    await expect(resume()).toHaveAttribute('href', destination);
    await userEvent.click(await canvas.findByRole('tab', { name: m.book_catalogue_read() }));
    await expect(await canvas.findByRole('tab', { name: m.book_catalogue_read() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() =>
      expect(context.canvasElement.querySelectorAll('[data-slot="hosted-contents-branch"] a')).toHaveLength(8),
    );
    const branch = context.canvasElement.querySelector<HTMLElement>('[data-slot="hosted-contents-branch"]')!;
    const firstChapter = branch.querySelector('a')!.href;
    await revealRows(branch, 16);
    await revealRows(branch, 24);
    await expect(branch.querySelector('a')!.href).toBe(firstChapter);
    await revealRows(branch, 8, true);
    await expect(branch.querySelector('a')!.href).toBe(firstChapter);
    resume().focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(/次日清早，她拿了書往園裡去/)).toBeVisible();
  },
};

export const ReviewActions: Story = {
  name: 'Interaction · save, watch and report a review',
  tags: ['!dev', 'interaction'],
  parameters: { admitted: ['personal_library', 'collections', ...reviewActions] },
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const view = within(context.canvasElement);
    const portal = within(context.canvasElement.ownerDocument.body);
    const review = (await view.findByRole('link', { name: openingReview })).closest('article')!;
    const menu = within(review).getByRole('button', { name: `${m.report_more()}: ${openingReview}` });
    const select = async (label: string) => {
      await userEvent.click(menu);
      await userEvent.click(await portal.findByText(label, { exact: true }));
    };
    const closeWatch = async (dialog: ReturnType<typeof within>) => {
      await userEvent.click(dialog.getByRole('button', { name: m.report_copy_recovery_close() }));
      await waitFor(() => expect(menu).toHaveFocus());
    };
    const save = within(review).getByRole('button', { name: m.favorites_save() });
    await expect(save.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(save).toHaveAccessibleName(m.favorites_saved()));
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(save).toHaveAccessibleName(m.favorites_save()));
    await select(m.thread_watch_watch());
    const watch = within(await portal.findByRole('dialog', { name: m.thread_watch_watch() }));
    await userEvent.click(await watch.findByRole('button', { name: m.thread_watch_watch() }));
    await expect(await watch.findByRole('button', { name: m.thread_watch_stop() })).toBeVisible();
    await closeWatch(watch);
    await select(m.report_action());
    const report = await portal.findByRole('dialog', { name: m.report_title() });
    await expect(report).toBeVisible();
    await userEvent.click(within(report).getByRole('button', { name: m.report_cancel() }));
    await waitFor(() => expect(menu).toHaveFocus());
  },
};

export const SaveBookState: Story = {
  name: 'Interaction · save and manage a reading status',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const planned = recordedBookState('planned')!;
    await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const trigger = await bookShelfState(context);
    await chooseSelectValue(trigger, planned);
    const current = () => canvas.getByRole('combobox', { name: m.library_subject_entry() });
    await waitFor(() => expectSelectValue(current(), planned));
    const label = current().querySelector('[data-library-entry-state]')!.textContent!;
    await expect(await canvas.findByText(m.library_subject_state_saved({ state: label }))).toBeVisible();
    await waitFor(() => expect(current()).toHaveFocus());
    await chooseSelectOptionByName(current(), m.library_entry_management_reading());
    await expect(
      await canvas.findByRole('heading', { level: 1, name: m.library_entry_management_reading() }),
    ).toBeVisible();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-library-entry-state]')).toHaveTextContent(label),
    );

    await userEvent.click(
      canvas.getByRole('link', { name: (text) => text.startsWith(m.library_entry_management_back()) }),
    );
    await atView(context, 'overview');
    await expect(await canvas.findByRole('link', { name: m.book_subject_read() })).toBeVisible();
    await expectSelectValue(await bookShelfState(context), planned);
  },
};

export const CommunityReviewStars: Story = {
  name: 'Interaction · filter book reviews by score range',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const list = () => context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    const range = context.canvasElement.querySelector<HTMLAnchorElement>('a[data-star-band="7"]')!;
    await expect(new URL(range.href).searchParams.get('stars')).toBe('7');
    await userEvent.click(context.canvasElement.querySelector<HTMLElement>('[data-slot="work-rating-headline"]')!);
    await atView(context, 'reviews');
    const band = (stars: number) => list().querySelector<HTMLElement>(`[data-star-band="${stars}"]`)!;
    await waitFor(() => expect(band(7)).toBeVisible());
    await expect(list().querySelectorAll('[data-star-band]')).toHaveLength(10);
    const leading = within(list()).getByRole('link', { name: openingReview }).closest('article')!;
    await expect(leading.querySelector('[data-slot="review-score"]')).toHaveTextContent('8.5 / 10');
    await expect(leading.querySelector('[data-slot="subject-community-preview"]')).toBeNull();

    const progress = { name: m.route_loading_page() };
    const whileReviewsLoad = async (activate: () => Promise<unknown>) => {
      const current = list();
      const title = context.canvasElement.querySelector('[data-slot="subject-header"]')!;
      const count = current.querySelector('[data-slot="book-review-window"]');
      await expect(canvas.queryByRole('progressbar', progress)).toBeNull();
      const hold = holdClassicBookReviewPage();
      try {
        await activate();
        await waitFor(() => expect(current).toHaveAttribute('aria-busy', 'true'));
        await hold.started;
        const bar = await canvas.findByRole('progressbar', progress);
        await expect(bar).toBeVisible();
        const bounds = bar.getBoundingClientRect();
        await expect(bounds.top).toBe(0);
        await expect(bounds.width).toBe(context.canvasElement.ownerDocument.documentElement.clientWidth);
        await expect(bounds.height).toBeGreaterThan(0);
        await expect(title).toBeVisible();
        await expect(list()).toBe(current);
        await expect(canvas.queryByText(m.route_loading_detail(), { exact: true })).toBeNull();
        await expect(count).toBeVisible();
      } finally {
        hold.release();
      }
      await waitFor(() => expect(canvas.queryByRole('progressbar', progress)).toBeNull());
    };

    await whileReviewsLoad(() => userEvent.click(band(7)));
    await atView(context, 'reviews');
    const short = await canvas.findByRole('link', { name: 'A slower second reading helped' });
    await expect(short).toBeVisible();
    await waitFor(() =>
      expect(within(short.closest('article')!).queryByText(m.home_card_expand(), { exact: true })).toBeNull(),
    );
    await expect(canvas.queryByRole('link', { name: openingReview })).toBeNull();
    await waitFor(() => expect(band(7)).toHaveAttribute('aria-current', 'true'));
    expect(new URL((band(7) as HTMLAnchorElement).href).searchParams.has('stars')).toBe(false);
    const search = canvas.getByRole('searchbox', { name: m.subject_book_review_search() });
    await userEvent.type(search, 'slower second reading');
    await whileReviewsLoad(() => userEvent.keyboard('{Enter}'));
    await waitFor(() => expect(within(list()).getAllByRole('article')).toHaveLength(1));
    await expect(band(7)).toHaveAttribute('aria-current', 'true');
    const selectedBand = band(7);
    expect(new URL((selectedBand as HTMLAnchorElement).href).searchParams.get('q')).toBe('slower second reading');
    await whileReviewsLoad(() => userEvent.click(selectedBand));
    await waitFor(() => expect(band(7)).not.toHaveAttribute('aria-current'));
    await expect(band(7)).toBe(selectedBand);
    await expect(selectedBand).toHaveFocus();
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue(
      'slower second reading',
    );
    window.history.back();
    await waitFor(() => expect(band(7)).toHaveAttribute('aria-current', 'true'));
    window.history.forward();
    await waitFor(() => expect(band(7)).not.toHaveAttribute('aria-current'));
  },
};

export const OverviewDetailsAndDiscussion: Story = {
  name: 'Interaction · disclose details and open discussion',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await Home.play!(context);
    const canvas = within(context.canvasElement);
    const details = await openBookDetails(context);
    await expect(within(details).queryByRole('link', { name: m.subject_details() })).toBeNull();
    const facts = details.querySelector('[data-slot="subject-facts"]')!;
    await expect(facts).toBeVisible();
    await expect(facts).toHaveTextContent('1791');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      const menu = context.canvasElement.querySelector<HTMLElement>('[data-slot="book-more-actions"]')!;
      expect(within(menu).getByRole('button', { name: m.report_more() })).toHaveFocus();
    });
    const discussion = canvas.getByRole('navigation', { name: m.subject_community_join() });
    await userEvent.click(discussion.querySelector('[data-view="discussion"]')!);
    await atView(context, 'discussion');
    const feed = await canvas.findByRole('region', { name: m.subject_discussion_feed() });
    await expect(within(feed).getByRole('link', { name: 'Reading Dream of the Red Chamber together' })).toBeVisible();
    window.history.back();
    await waitFor(() => {
      const navigation = canvas.getByRole('navigation', { name: m.subject_community_join() });
      expect(navigation.querySelector('[data-view="discussion"]')).toHaveFocus();
    });
  },
};

export const ReaderQuestions: Story = {
  name: 'Interaction · open a reader question and return to the list',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory member={false} />,
  play: async (context) => {
    await classicBookReady(false)(context);
    const canvas = within(context.canvasElement);
    const community = canvas.getByRole('navigation', { name: m.subject_community_join() });
    const entry = within(community).getByRole('link', { name: m.subject_questions() });
    const overviewHref = new URL(entry.getAttribute('href')!, document.baseURI);
    overviewHref.pathname = overviewHref.pathname.replace(/\/questions$/, '');
    entry.focus();
    await userEvent.keyboard('{Enter}');
    const questions = await canvas.findByRole('region', { name: m.subject_questions() });
    await expect(canvas.getByRole('heading', { level: 1, name: m.subject_questions() })).toBeVisible();
    await expect(canvas.queryByRole('navigation', { name: m.subject_community_views() })).toBeNull();
    const frame = context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-frame"]')!;
    const title = frame.querySelector<HTMLAnchorElement>('#subject-heading a')!;
    const discussion = within(frame.querySelector('header')!).getByRole('link', { name: m.subject_discussion() });
    await expect(discussion).toBeVisible();
    await expect(title).toBeVisible();
    // Router links may expose Unicode, while plain anchors serialize the same URL with escaped path segments.
    await expect(title).toHaveProperty('href', overviewHref.href);
    await expect(discussion).toHaveProperty('href', `${overviewHref.href}/discussion`);
    await expect(frame.querySelector('[data-slot="view-tabs"]')).not.toBeVisible();
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth + 1);
    const tools = frame.querySelector<HTMLDetailsElement>('details[data-slot="subject-tools"]')!;
    const toggle = tools.querySelector('summary')!;
    await toggleSubjectDisclosure(toggle, true);
    const views = within(frame).getByRole('navigation', { name: m.subject_views() });
    await expect(within(views).queryByRole('link', { current: 'page' })).toBeNull();
    await expect(views.querySelector('a[href$="/questions"]')).toBeNull();
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    await expect(toggle).toHaveFocus();
    await expect(views).not.toBeVisible();
    await expect(canvas.getByRole('link', { name: m.subject_question_ask() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/publish\/[^/]+\/question\?/),
    );
    const name = 'Which chapter introduces the Grand View Garden?';
    const opening = within(questions).getByRole('link', { name });
    const rows = questions.querySelectorAll('[data-feed-kind="question"]');
    await expect(rows[1]).toContainElement(opening);
    const origin = new URL(opening.getAttribute('href')!, document.baseURI).searchParams.get('subjectReturn')!;
    await expect(origin).toMatch(/\/questions#subject-question-/);
    await userEvent.click(opening);
    const back = await canvas.findByRole('link', { name: m.thread_discussion_question_view() });
    await expect(back).toHaveProperty('href', new URL(origin, document.baseURI).href);
    await userEvent.click(back);
    const returned = await canvas.findByRole('region', { name: m.subject_questions() });
    const originalRow = within(returned).getByRole('link', { name });
    await expect(originalRow).toBeVisible();
    await waitFor(() => expect(originalRow).toHaveFocus());
  },
};

export const Discussion: Story = {
  render: () => <ClassicBookStory view="discussion" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const canvas = within(context.canvasElement);
    const realms = await canvas.findByRole('region', { name: m.subject_discussion_realms() });
    await expect(within(realms).getByRole('link', { name: 'Red Chamber Reading Circle' })).toBeVisible();
    const feed = canvas.getByRole('region', { name: m.subject_discussion_feed() });
    await expect(feed.compareDocumentPosition(realms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const filters = canvas.getByRole('navigation', { name: m.subject_community_views() });
    await expect(within(filters).queryByRole('link', { name: m.subject_discussion() })).toBeNull();
    await expect(within(filters).getByRole('link', { name: m.quotation_title() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/quotations$/),
    );
    await expect(within(filters).getByRole('link', { name: m.subject_questions() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/questions$/),
    );
    const discussions = within(feed);
    const picker = await discussions.findByText(m.thread_search_replies());
    const pages = discussions.getAllByRole('link', { name: visitedPageName(2) });
    await expect(pages).toHaveLength(2);
    const next = pages[1]!;
    const first = feed.querySelector('ol > li')!;
    await expect(picker.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(first.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(discussions.getByRole('link', { name: 'Reading Dream of the Red Chamber together' })).toBeVisible();
    await expect(discussions.getByRole('link', { name: openingReview })).toBeVisible();
    await expect(discussions.getByRole('link', { name: 'Truth within illusion' })).toHaveAttribute(
      'href',
      expect.stringContaining('/quotations'),
    );
    await expect(
      discussions.getByRole('link', { name: 'Which chapter introduces the Grand View Garden?' }),
    ).toBeVisible();
  },
};

export const DiscussionPages: Story = {
  name: 'Discussion · return from a later page',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="discussion" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const canvas = within(context.canvasElement);
    const feed = () => canvas.getByRole('region', { name: m.subject_discussion_feed() });
    const pager = () => within(feed()).getByRole('navigation', { name: m.subject_discussion_feed() });
    within(pager())
      .getByRole('link', { name: visitedPageName(2) })
      .focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(pager().querySelector('[aria-current="page"]')).toHaveTextContent('2'));
    await waitFor(() => expect(feed()).toHaveFocus());
    await userEvent.click(within(pager()).getByRole('link', { name: visitedPageName(1) }));
    await waitFor(() => expect(pager().querySelector('[aria-current="page"]')).toHaveTextContent('1'));
    await expect(within(feed()).getByRole('link', { name: openingReview })).toBeVisible();
  },
};

export const FindReviewReply: Story = {
  name: 'Discussion · find a later reply on a review',
  tags: ['!dev', 'interaction'],
  parameters: { admitted: ['realm_discussion_classification', 'realm.discussion_classifications'] },
  render: () => <ClassicBookStory view="discussion" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const linked = await within(context.canvasElement).findByRole('link', {
      name: m.subject_discussion_linked_in({ realm: chamberRealm.title }),
    });
    await expect(linked).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${chamberRealm.id}?view=classification&source=managed&subject=${classicBook(frontPageClassic).id}`,
    );
    const feed = within(
      await within(context.canvasElement).findByRole('region', { name: m.subject_discussion_feed() }),
    );
    await userEvent.click(await feed.findByText(m.thread_search_replies()));
    const form = within(await feed.findByRole('search', { name: m.thread_search_replies() }));
    const field = form.getByRole('searchbox', { name: m.gapreplysearch_field() });
    await userEvent.type(field, 'crabapple poem{Enter}');
    const list = () => feed.queryByRole('list', { name: m.thread_search_replies() });
    // This reply is in the third search window, after two empty windows.
    await userEvent.click(await feed.findByRole('button', { name: m.threads_next_page() }));
    await userEvent.click(await feed.findByRole('button', { name: m.threads_next_page() }));
    const match = within(await feed.findByRole('list', { name: m.thread_search_replies() }));
    await expect(match.getByText(/crabapple poem/)).toBeVisible();
    const [location, revision] = match.getAllByRole('link');
    const href = new URL(location!.getAttribute('href')!, document.baseURI);
    await expect(href.searchParams.get('subjectReturn')).toMatch(/\/discussion#subject-(?:community-feed|replies-)/);
    await expect(href.href).not.toContain('crabapple');
    await expect(revision).toHaveAttribute('href', expect.stringContaining('/revisions/'));
    await userEvent.clear(field);
    await expect(list()).toBeNull();
  },
};

export const FindUnansweredDiscussion: Story = {
  name: 'Discussion · find an opening with no replies and return to it',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="discussion" query="sort=oldest&replyStatus=no-replies" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const canvas = within(context.canvasElement);
    const feed = within(await canvas.findByRole('region', { name: m.subject_discussion_feed() }));
    const name = 'Reading Dream of the Red Chamber together';
    const row = feed.getByRole('link', { name });
    const origin = new URL(row.getAttribute('href')!, document.baseURI).searchParams.get('subjectReturn')!;
    const book = classicBook(frontPageClassic).id;
    const visit = new URL(origin, document.baseURI);
    await expect(visit.hash).toBe(`#subject-opening-${classicFixtureId(book, 501)}`);
    await expect(Object.fromEntries(visit.searchParams)).toEqual({ sort: 'oldest', replyStatus: 'no-replies' });

    await userEvent.click(await feed.findByText(m.rcm_search()));
    const form = within(await feed.findByRole('search', { name: m.rcm_search() }));
    const field = form.getByRole('searchbox', { name: m.selection_search_phrase() });
    await expect(feed.queryByRole('button', { name: m.thread_related_continue() })).toBeNull();
    await userEvent.type(field, 'first reading-group meeting{Enter}');
    const results = () => feed.findByRole('list', { name: m.rcm_search() });
    const [opening, evidence] = within(await results()).getAllByRole('link');
    const postId = classicFixtureId(book, 511);
    const location = new URL(opening!.getAttribute('href')!, document.baseURI);
    await expect(Object.fromEntries(location.searchParams)).toEqual({ post: postId, subjectReturn: origin });
    await expect(location.hash).toBe(`#post-${postId}`);
    await expect(evidence).toHaveAttribute(
      'href',
      `/${getLocale()}/posts/${postId}/revisions/${classicFixtureId(book, 521)}`,
    );

    await userEvent.clear(field);
    await userEvent.type(field, 'together{Enter}');
    const current = within(await results()).getByRole('link');
    const target = new URL(current.getAttribute('href')!, document.baseURI);
    await expect(target.pathname).toBe(`/${getLocale()}/threads/${classicFixtureId(book, 501)}`);
    await expect(Object.fromEntries(target.searchParams)).toEqual({ subjectReturn: origin });
    await expect(target.hash).toBe('');
    await userEvent.click(current);
    const subjects = await canvas.findByRole('list', { name: m.thread_subjects_heading() });
    const back = within(subjects).getByRole('link', { name: m.subject_discussion() });
    await expect(back).toHaveProperty('href', visit.href);
    await userEvent.click(back);
    const returned = await canvas.findByRole('region', { name: m.subject_discussion_feed() });
    await waitFor(() => expect(within(returned).getByRole('link', { name })).toHaveFocus());
  },
};

export const EmptyDiscussionWindows: Story = {
  name: 'Discussion · skip hidden openings and Realms together',
  tags: ['interaction'],
  render: () => (
    <ClassicBookStory
      view="discussion"
      query="sort=oldest&communityCursor=undisclosed-feed&realmsCursor=undisclosed-realms"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: chamberRealm.title }, { timeout: 15000 })).toBeVisible();
    await expect(canvasElement.querySelector('#subject-community-feed [data-content-item-link]')).toBeVisible();
    const next = canvasElement.querySelector<HTMLAnchorElement>('#subject-community-feed a[rel="next"]')!;
    await expect(next).toHaveAttribute('href', expect.stringContaining('realmsCursor=visible-realms'));
    await expect(next).toHaveAttribute('href', expect.stringContaining('sort=oldest'));
  },
};
export const ExpiredDiscussion: Story = {
  name: 'Discussion · expired page in oldest first order',
  render: () => <ClassicBookStory view="discussion" query="sort=oldest&communityCursor=expired" />,
};

export const AskInReadingRealm: Story = {
  name: 'Interaction · ask a question in the reading realm',
  tags: ['!dev', 'interaction'],
  parameters: { admitted: ['realm_discussion_classification', 'realm.discussion_classifications'] },
  render: () => <ClassicBookStory view="discussion" query="sort=oldest&replyStatus=no-replies" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const canvas = within(context.canvasElement);
    const realms = await canvas.findByRole('region', { name: m.subject_discussion_realms() });
    const linked = `/${getLocale()}/realms/${chamberRealm.id}?view=classification&source=managed&subject=${classicBook(frontPageClassic).id}&sort=oldest&replyStatus=no-replies`;
    await expect(
      await within(realms).findByRole('link', { name: m.subject_discussion_linked_in({ realm: chamberRealm.title }) }),
    ).toHaveAttribute('href', linked);
    await userEvent.click(
      within(realms).getByRole('link', {
        name: m.subject_question_ask_realm({ realm: 'Red Chamber Reading Circle' }),
      }),
    );
    const questions = await canvas.findByRole('region', { name: m.subject_questions() });
    await expect(
      within(questions).getByRole('link', { name: 'Which chapter introduces the Grand View Garden?' }),
    ).toBeVisible();
    await expect(within(questions).queryByRole('link', { name: openingReview })).toBeNull();
    const ask = canvas.getByRole('link', {
      name: m.subject_question_ask_realm({ realm: 'Red Chamber Reading Circle' }),
    });
    await expect(ask).toHaveAttribute('href', expect.stringMatching(/\/publish\/[^/]+\/question\?/));
    await expect(
      await canvas.findByRole('link', { name: m.subject_question_linked_in({ realm: chamberRealm.title }) }),
    ).toHaveAttribute('href', linked + '&questionsOnly=yes');
  },
};

export const ReadCommunityQuotation: Story = {
  name: 'Interaction · read an exact quotation from Discussion',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="discussion" />,
  play: async (context) => {
    await atView(context, 'discussion');
    const canvas = within(context.canvasElement);
    const feed = await canvas.findByRole('region', { name: m.subject_discussion_feed() });
    await userEvent.click(within(feed).getByRole('link', { name: 'Truth within illusion' }));
    await expect(await canvas.findByText('假作真時真亦假，無為有處有還無。')).toBeVisible();
  },
};

export const Contents: Story = {
  render: () => <ClassicBookStory view="contents" />,
  play: async (context) => {
    await atView(context, 'contents');
    const outline = await within(context.canvasElement).findByRole('region', { name: m.book_catalogue_records() });
    await waitFor(() => expect(within(outline).getAllByRole('link')).toHaveLength(8));
  },
};

export const ChapterDetails: Story = {
  name: 'Reader · Chapter details and favorites',
  render: () => <ClassicBookStory chapter={2} />,
};
export const ChapterComments: Story = {
  name: 'Reader · Chapter comments',
  render: () => <ClassicBookStory chapter={2} view="discussion" />,
};

export const LinkedChapter: Story = {
  name: 'Guest · chapter record with online text',
  render: () => <ClassicBookStory member={false} chapter={1} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const read = await page.findByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) });
    const contents = within(page.getByRole('navigation', { name: m.subject_contents() })).getByRole('link');
    const back = new URL(read.getAttribute('href')!, document.baseURI).searchParams.get('workReturn');
    await expect(new URL(back!, document.baseURI).searchParams.get('via')).toBe(contents.getAttribute('href'));
  },
};

export const PrintChapter: Story = {
  name: 'Discuss and quote a print chapter',
  render: () => <ClassicBookStory chapter={120} accountId={catalogueContributor} />,
  play: async (context) => {
    const page = within(context.canvasElement);
    await expect(await page.findByText(m.book_catalogue_unlinked())).toBeVisible();
    await expect(page.queryByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) })).toBeNull();
    await expect(await page.findByRole('button', { name: m.quote_add() })).toBeVisible();
  },
};

export const ExpandContents: Story = {
  name: 'Interaction · expand the list and return from a chapter record or the online outline',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="contents" />,
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const outline = within(await canvas.findByRole('region', { name: m.book_catalogue_records() }));
    for (const count of [16, 24, 32]) {
      await userEvent.click(await outline.findByRole('button', { name: m.disclosure_show_more() }));
      await waitFor(() => expect(outline.getAllByRole('link')).toHaveLength(count));
    }
    await userEvent.click(outline.getByRole('button', { name: m.disclosure_show_less() }));
    await expect(outline.getAllByRole('link')).toHaveLength(8);
    await userEvent.click(outline.getAllByRole('link')[1]!);
    const second = await canvas.findByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) });
    await expect(second).toHaveAttribute('href', expect.stringContaining(catalogueStressId(220202)));
    await userEvent.click(await canvas.findByText(m.book_catalogue_previous()));
    const read = await canvas.findByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) });
    await expect(read).toHaveAttribute('href', expect.stringContaining('bodySha256='));
    await userEvent.click(read);
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_back_to_chapter() }));
    await expect(await canvas.findByText(m.book_catalogue_next())).toBeVisible();
    await waitFor(() => expect(context.canvasElement.querySelector('[data-slot="chapter-overview"]')).toHaveFocus());
    const back = within(await canvas.findByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(await back.findByRole('link', { name: (label) => label.endsWith(m.subject_contents()) }));
    const contents = within(await canvas.findByRole('region', { name: m.book_catalogue_records() }));
    await waitFor(() => expect(contents.getAllByRole('link')[0]).toHaveFocus());
    await userEvent.click(canvas.getByRole('tab', { name: m.book_catalogue_read() }));
    const online = within(await canvas.findByRole('tabpanel', { name: m.book_catalogue_read() }));
    const hosted = (await online.findAllByRole('link'))[0]!;
    const workReturn = new URL(hosted.getAttribute('href')!, document.baseURI).searchParams.get('workReturn');
    await expect(new URL(workReturn!, document.baseURI).searchParams.has('focus')).toBe(false);
    await userEvent.click(hosted);
    await userEvent.click(await canvas.findByRole('link', { name: m.publication_back() }));
    await waitFor(() => expect(canvas.getByRole('tab', { name: m.book_catalogue_read() })).toHaveFocus());
  },
};

export const Characters: Story = {
  render: () => <ClassicBookStory view="characters" />,
  play: (context) => atView(context, 'characters'),
};

export const Reviews: Story = {
  name: 'Book reviews',
  render: () => <ClassicBookStory view="reviews" />,
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    const write = await canvas.findByRole('link', { name: m.subject_book_review_write() });
    await expect(write).toHaveAttribute('href', expect.stringContaining(`/publish/${PAGE_GLOBAL_CONTEXT}/review`));
    const title = await canvas.findByRole('link', { name: 'A family seen from inside its household' });
    const row = title.closest('article')!;
    await expect(row.querySelectorAll('[data-slot="feed-action-bar"]')).toHaveLength(1);
    await expect(row.querySelector('[data-slot="review-score"]')).toBeVisible();
    await expect(row.querySelector('[data-slot="community-activity"]')).toBeVisible();
    await expect(within(row).getByText(m.home_card_expand())).toBeVisible();
    await expect(row).not.toHaveTextContent('License');
    const second = canvas.getByRole('link', { name: 'The conversations between the poems' }).closest('article')!;
    await expect(second).toHaveTextContent('Gwen Field');
    await expect(canvas.getByRole('link', { name: visitedPageName(2) })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor='),
    );
  },
};

export const ChangeBookLanguage: Story = {
  name: 'Interaction · change the work language',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const more = context.canvasElement.querySelector('[data-slot="subject-other-views"] > summary')!;
    await userEvent.click(more);
    const language = await canvas.findByText(m.subject_book_language(), { selector: 'summary' });
    await userEvent.click(language);
    await userEvent.click(canvas.getByRole('button', { name: languageName('zh-Hant', getLocale()) ?? 'zh-Hant' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: '紅樓夢' })).toBeVisible();
    await expect(canvas.getByText(classicBook(frontPageClassic).descriptions['zh-Hant']!)).toHaveAttribute(
      'lang',
      'zh-Hant',
    );
    const about = context.canvasElement.querySelector('[data-slot="subject-summary"]')!;
    await expect(about).toHaveTextContent(classicBook(frontPageClassic).synopsis['zh-Hant']!);
    await expect(about).not.toHaveTextContent(/English \(en\)|\(zh-Hant\)/);
    await expect(more).toHaveFocus();
  },
};

export const CommunityReviewInteraction: Story = {
  name: 'Interaction · read and close one community review',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await Home.play!(context);
    const community = within(context.canvasElement).getByRole('region', { name: m.subject_book_community_reviews() });
    const [first, second] = within(community).getAllByRole('article');
    const row = within(first!);
    const body = first!.querySelector('[data-slot="content-preview-disclosure"]')!;
    const detail = body.querySelector('details')!;
    const full = within(detail.querySelector<HTMLElement>('div')!);
    await expect(full.getByText(openingTail)).not.toBeVisible();
    const summary = detail.querySelector('summary')!;
    await userEvent.click(row.getByText(m.home_card_expand(), { exact: true }));
    await expect(detail).toHaveAttribute('open');
    await expect(full.getByText(openingTail)).toBeVisible();
    await expect(second!.querySelector('details[open]')).toBeNull();
    await userEvent.click(await row.findByText(m.disclosure_show_less(), { exact: true }));
    await expect(summary).toHaveFocus();
    await expect(detail).not.toHaveAttribute('open');
    await expect(full.getByText(openingTail)).not.toBeVisible();
  },
};

export const ExpandReview: Story = {
  name: 'Interaction · expand a review and open its detail',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory view="reviews" />,
  play: async (context) => {
    await Reviews.play!(context);
    const canvas = within(context.canvasElement);
    const title = canvas.getByRole('link', { name: 'A family seen from inside its household' });
    const row = within(title.closest('article')!);
    const tail = /The household looks different when the poems lead the way/;
    await expect(row.getByText(tail, { selector: '[data-block-id]' })).not.toBeVisible();
    await userEvent.click(row.getByText(m.home_card_expand()));
    await expect(row.getByText(tail, { selector: '[data-block-id]' })).toBeVisible();
    await userEvent.click(await row.findByText(m.disclosure_show_less(), { exact: true }));
    await expect(row.getByText(tail, { selector: '[data-block-id]' })).not.toBeVisible();
    const origin = new URL(title.getAttribute('href')!, document.baseURI).searchParams.get('subjectReturn');
    await userEvent.click(title);
    const heading = await canvas.findByRole('heading', { level: 1, name: openingReview });
    await expect(heading).toBeVisible();
    const header = heading.closest('header')!;
    await expect(header.querySelector('[data-content-item-link="thread-subject-return"]')).toHaveAttribute(
      'href',
      origin!,
    );
    await expect(header.querySelector('[data-slot="thread-reader-actions"]')).toBeNull();
    await expect(header.querySelector('[data-slot="review-score"]')).toHaveTextContent('8.5 / 10');
    const opening = context.canvasElement.querySelector<HTMLElement>('[data-slot="conversation-opening"]')!;
    const body = opening.querySelector<HTMLElement>('.post-reading-document > p')!;
    const comments = context.canvasElement.querySelector('[data-slot="conversation-comments"]')!;
    await expect(body.compareDocumentPosition(comments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(Math.abs(body.getBoundingClientRect().left - heading.getBoundingClientRect().left)).toBeLessThan(1);
    await expect(canvas.queryByText(m.conversation_post_details())).toBeNull();
    await expect(canvas.queryByText(m.gapreplysearch_title())).toBeNull();
    const replies = context.canvasElement.querySelectorAll('[data-slot="conversation-reply"]');
    await expect(replies).toHaveLength(3);
    const toggle = within(replies[0]! as HTMLElement).getByRole('button', {
      name: m.thread_branch_collapse({ count: 1 }),
    });
    await userEvent.click(toggle);
    await expect(replies[1]).not.toBeVisible();
    await expect(replies[2]).toBeVisible();
    await userEvent.click(toggle);
    await expect(replies[1]).toBeVisible();
    window.history.back();
    await atView(context, 'reviews');
    const firstPage = context.canvasElement.querySelectorAll('[data-slot="review-list"] article').length;
    const laterTitle = chamberReviewExamples[firstPage - 1]!.title;
    await userEvent.click(canvas.getByRole('link', { name: visitedPageName(2) }));
    await expect(await canvas.findByRole('link', { name: laterTitle })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'A family seen from inside its household' })).toBeNull();
  },
};
