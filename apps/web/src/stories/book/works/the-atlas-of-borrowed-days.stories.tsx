import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { openReaderPanel } from '../../support/reader-panel';
import { chooseSortOption } from '../../support/sort-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  atlasEditions,
  atlasIntroductionFor,
  book,
  bookAuthor,
  bookCoauthor,
  bookIllustrator,
  bookContents,
  bookEditions,
  bookParts,
  bookPublisher,
  bookTranslator,
  bookStoryLabels,
  bookSource,
  bookSummary,
  bookRealm,
  editionSpecs,
  editionFormats,
  sideStories,
} from '../../../kernel/fixtures/book-showcase';
import {
  bookDiscussionTitles,
  bookReviewTitles,
  prepareBookShowcase,
  staleComparisonEdition,
} from '../../../kernel/fake/book-showcase';
import { chapterReaderId, prepareEditionChapters } from '../../../kernel/fake/library-checkpoint-story';
import { bookRatingText } from '../../../features/pages/book-rating-stars';
import { bookContentsChaptersFragment } from '../../../books/reader/book-link';
import { atlasShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { languageName } from '../../../subject/language';
import { subjectViewHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import {
  BookStory,
  atView,
  bookReady,
  historyTo,
  openBookDetails,
  tabs,
  visit,
} from '../../support/book-showcase-story';
import { PageStory, pageReady } from '../../page';
import { chooseEdition, compareEditions, openEditionMenu } from '../../support/edition-choices';

const meta = {
  title: 'Book/Works/The Atlas of Borrowed Days',
  id: 'pages-library-books',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Compare translated editions, follow a volume back to the work and explore its credited contributors. The contents include three parts and fifteen interludes.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Context = { canvasElement: HTMLElement };
function nativePage(page: number) {
  return { name: (name: string) => name.includes(m.library_window_number({ page })) };
}
function linkHref(link: HTMLElement) {
  const href = link.getAttribute('href');
  if (!href) throw new Error('Expected a destination on the Book link');
  return href;
}

function viaAddress(destination: URL) {
  const via = destination.searchParams.get('via');
  if (!via) throw new Error('Expected the Book link to preserve its return address');
  return via;
}

export const Home: Story = {
  name: 'Book overview',
  parameters: {
    reportPreview: true,
    docs: { description: { story: 'Reviewer totals and following are local Storybook samples.' } },
  },
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    await pinnedArticle(context);
  },
};

async function pinnedArticle({ canvasElement }: Context) {
  await waitFor(
    () => {
      const article = canvasElement.querySelector('[data-slot="about-post"]');
      expect(article).toHaveTextContent(
        getLocale().startsWith('zh') ? '港口的钟都会敲十三下' : 'the harbour clock strikes thirteen',
      );
      expect(article).not.toHaveTextContent('A new map of the east quay');
    },
    { timeout: 15000 },
  );
  return within(canvasElement.querySelector<HTMLElement>('[data-slot="about-post"]')!);
}

export const SideStoryReturn: Story = {
  name: 'Interaction · open a side story and return to the same title',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const side = (story: (typeof sideStories)[number]) =>
      within(
        canvasElement.querySelector<HTMLElement>(
          '[data-slot="reading-overview-sections"] [data-slot="book-related-works"]',
        )!,
      ).getByRole('link', { name: bookSummary(story.id, getLocale()).label.value });
    const first = sideStories[0]!;
    const second = sideStories[1]!;
    const link = side(first);
    await expect(link).toBeVisible();
    await expect(canvas.queryByText(m.work_parts_overview())).toBeNull();
    const destination = new URL(linkHref(link), window.location.origin);
    await expect(destination.pathname.split('/')[3]).toBe(first.id);
    link.focus();
    await userEvent.keyboard('{Enter}');
    const firstSummary = bookSummary(first.id, getLocale());
    await canvas.findByRole('heading', { level: 1, name: firstSummary.label.value });
    const lead = canvasElement.querySelector<HTMLElement>('[data-slot="subject-header"]')!;
    await expect(lead.querySelector('[data-slot="cover-placeholder-title"]')).toHaveTextContent(
      firstSummary.label.value,
    );
    await expect(lead.querySelector('[data-slot="subject-summary"]')).toHaveTextContent(
      firstSummary.description!.value,
    );
    await expect(lead.querySelector('[data-slot="work-rating-headline"]')).toBeNull();
    await expect(
      within(lead).getByRole('link', { name: bookSummary(book.id, getLocale()).label.value }),
    ).toHaveAttribute('href', expect.stringContaining(book.id));
    const back = await canvas.findByRole('link', { name: m.recording_reader_return() });
    await expect(back).toHaveAttribute('href', viaAddress(destination));
    await userEvent.click(back);
    await waitFor(() => expect(side(first)).toHaveFocus(), { timeout: 8000 });
    // The newer browser visit must win over the first title still in the return URL.
    await userEvent.click(side(second));
    await canvas.findByRole('heading', { level: 1, name: bookSummary(second.id, getLocale()).label.value });
    await historyTo(context, 'back', 'overview');
    await waitFor(() => expect(side(second)).toHaveFocus(), { timeout: 8000 });
  },
};

export const IntroductionSections: Story = {
  name: 'Interaction · inspect the introduction and return from a section',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const article = await pinnedArticle(context);
    const atlasIntroduction = atlasIntroductionFor(getLocale());
    const lastSection = getLocale().startsWith('zh') ? '最后一道折痕' : 'The last fold';
    const details = article.getByRole('button', { name: m.conversation_post_details() });
    await userEvent.click(details);
    const panel = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.conversation_post_details(),
      }),
    );
    await expect(panel.getByRole('link', { name: m.subject_review_summary_post() })).toHaveAttribute(
      'href',
      `/${getLocale()}/posts/${atlasIntroduction.postId}/revisions/${atlasIntroduction.revisionId}`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details).toHaveFocus());
    const title = m.book_reader_outline();
    const outline = within(article.getByRole('navigation', { name: title }));
    await expect(outline.queryByRole('button', { name: lastSection })).toBeNull();
    await userEvent.click(outline.getByRole('button', { name: m.book_reader_expand_outline() }));
    const last = outline.getByRole('button', { name: lastSection });
    await userEvent.click(last);
    await expect(article.getByRole('heading', { name: new RegExp(lastSection) })).toHaveFocus();
    await userEvent.tab();
    await expect(article.getByRole('button', { name: m.post_sections_return() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(last).toHaveFocus();
  },
};

export const RetryIntroduction: Story = {
  name: 'Retry the introduction as a visitor',
  render: () => <BookStory state="about-retry" member={false} />,
  play: async (context) => {
    await bookReady(context);
    const page = within(context.canvasElement);
    await page.findByText(m.exact_revision_problem());
    await userEvent.click(page.getByRole('button', { name: m.exact_revision_retry() }));
    await pinnedArticle(context);
  },
};

export const WithdrawnIntroduction: Story = {
  name: 'Synopsis after the introduction is withdrawn',
  render: () => <BookStory state="about-withdrawn" />,
  play: bookReady,
};

export const CreditsAndReviewActions: Story = {
  name: 'Interaction · check contributor links, edition disclosure and review actions',
  tags: ['!dev', 'interaction'],
  parameters: { reportPreview: true },
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await waitFor(() => {
      const rail = canvasElement.querySelector<HTMLElement>('[data-book-lead] [data-slot="subject-primary-actions"]')!;
      expect(within(rail).getByText(bookRatingText(8.5, getLocale()))).toBeVisible();
    });
    const lead = canvasElement.querySelector('[data-book-lead]')!;
    await expect(lead.querySelector('[data-slot="subject-creators"] > a')).toHaveAttribute(
      'href',
      expect.stringContaining('/credits'),
    );
    await expect(lead.querySelector('[data-slot="work-rating-headline"]')).toHaveTextContent(
      m.subject_review_profile_reviews({ count: '181' }),
    );
    await expect(lead.querySelector('[data-slot="book-length"]')).toHaveTextContent(
      m.book_overview_words({ count: new Intl.NumberFormat(getLocale()).format(128400) }),
    );
    const destinations = lead.querySelector<HTMLElement>('[data-slot="overview-fact-links"]')!;
    const work = { id: book.id, label: bookSummary(book.id, getLocale()).label.value };
    for (const view of ['details', 'editions'] as const) {
      const link = destinations.querySelector(`a[data-view="${view}"]`)!;
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', subjectViewHref(work, getLocale(), view));
    }
    const byline = within(lead.querySelector<HTMLElement>('[data-slot="subject-creators"]')!);
    for (const credit of [bookAuthor, bookCoauthor, bookIllustrator]) {
      await expect(byline.getByRole('link', { name: credit.label })).toHaveAttribute(
        'href',
        expect.stringContaining(credit.id),
      );
    }
    await expect(byline.getByText('(Illustrator)')).toBeVisible();
    await expect(byline.queryByRole('link', { name: 'Hana Mori' })).toBeNull();
    const actions = within(lead.querySelector<HTMLElement>('[data-slot="subject-primary-actions"]')!);
    await expect(await actions.findByRole('combobox', { name: m.library_subject_entry() })).toBeVisible();
    const collection = await actions.findByRole(
      'button',
      { name: m.library_subject_add_collection() },
      { timeout: 8000 },
    );
    await expect(collection).toBeEnabled();
    await expect(actions.queryByRole('link', { name: m.book_reader_open_books() })).toBeNull();

    const tags = () => canvasElement.querySelector<HTMLElement>('[data-slot="book-tags"]')!;
    const tagCount = () => tags().querySelectorAll('[data-tag-action="browse"]').length;
    await expect(tagCount()).toBe(6);
    await userEvent.click(within(tags()).getByRole('button'));
    await waitFor(() => {
      expect(within(tags()).getByRole('button')).toHaveAttribute('aria-expanded', 'true');
      expect(tagCount()).toBe(8);
    });
    await userEvent.click(within(tags()).getByRole('button'));
    await waitFor(() => expect(tagCount()).toBe(6));

    const sources = canvasElement.querySelector<HTMLElement>('[data-slot="subject-sources"]')!;
    const catalogue = within(sources).getByText('Lantern Quay Press · Autumn catalogue').closest('li')!;
    await userEvent.click(catalogue.querySelector('summary')!);
    await expect(await within(catalogue).findByText('18')).toBeVisible();
    await expect(within(catalogue).getByText('19')).toBeVisible();
    await expect(within(catalogue).getByText(bookAuthor.label)).toBeVisible();
    const details = await openBookDetails(context);
    const editions = details.querySelector<HTMLElement>('[data-slot="subject-list"]')!;
    await expect(within(editions).getByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await expect(editions.querySelectorAll('article').length).toBeLessThanOrEqual(12);
    await expect(editions.querySelector('a[rel="next"]')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(lead.querySelector('[data-slot="book-more-actions"] button')).toHaveFocus());
    const bar = tabs(canvasElement);
    await expect(lead).not.toContainElement(bar);
    await expect(bar.querySelector('[data-view="overview"]')).toHaveAttribute('aria-selected', 'true');
    const author = canvas.getByRole('region', { name: m.subject_about_author() });
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const rows = Array.from(community.querySelectorAll<HTMLElement>('[data-slot="subject-review"]'));
    await expect(rows).toHaveLength(3);
    await expect(within(community).queryByRole('searchbox')).toBeNull();
    await expect(community.querySelector('[data-slot="book-review-window"]')).toHaveTextContent(
      m.subject_book_review_window({ first: '1', last: '3', count: '181' }),
    );
    await expect(community.querySelector('details[open]')).toBeNull();
    const review = within(rows[0]!).getByRole('link', { name: bookReviewTitles[0]! });
    const marks = rows[0]!.querySelector('[data-slot="review-score"]');
    const formatCount = new Intl.NumberFormat(getLocale());
    await waitFor(() => expect(marks).toHaveTextContent(`${formatCount.format(7)} / ${formatCount.format(10)}`));
    const profile = rows[0]!.querySelector<HTMLElement>('[data-slot="community-native-author"]')!;
    const reviewer = within(profile).getByRole('link');
    await expect(reviewer).toHaveAccessibleName(expect.stringContaining(atlasShowcaseReviewer.displayName));
    await expect(reviewer).toHaveAccessibleName(
      expect.stringContaining(m.subject_review_profile_reviews({ count: '494' })),
    );
    profile.scrollIntoView({ block: 'center' });
    await expect(
      await within(profile).findByRole('button', {
        name: `${m.library_follow()}: @${atlasShowcaseReviewer.handle}`,
      }),
    ).toBeVisible();
    await expect(within(profile).getByText(m.library_follow(), { exact: true })).toBeVisible();
    const portal = within(canvasElement.ownerDocument.body);
    // Both reviews have personal actions. Only the first supplies current reporting advice.
    for (const [index, row] of rows.slice(0, 2).entries()) {
      const actions = within(row.querySelector<HTMLElement>('[data-slot="feed-action-bar"]')!);
      const save = await actions.findByRole('button', { name: m.favorites_save() });
      await waitFor(() => expect(save).toBeEnabled());
      if (index === 0) {
        save.focus();
        await userEvent.keyboard('{Enter}');
        await waitFor(() => expect(save).toHaveAccessibleName(m.favorites_saved()));
      }
      const name = `${m.report_more()}: ${bookReviewTitles[index]}`;
      const trigger = actions.getByRole('button', { name });
      trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
      await userEvent.click(trigger);
      const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
      const menu = await portal.findByRole(sheet ? 'dialog' : 'menu', { name: sheet ? m.report_more() : name });
      const items = within(menu);
      const role = sheet ? 'button' : 'menuitem';
      await waitFor(() => {
        for (const name of [m.report_copy(), m.thread_reading_share(), m.thread_watch_watch()])
          expect(items.getByRole(role, { name })).toBeVisible();
        if (index === 0) {
          const report = items.getByRole(role, { name: m.report_action() });
          expect(report).toBeVisible();
          expect(report).toBeEnabled();
          expect(report).not.toHaveAttribute('aria-disabled', 'true');
        } else expect(items.queryByText(m.report_action(), { exact: true })).toBeNull();
      });
      await userEvent.keyboard('{Escape}');
      await waitFor(() => {
        expect(menu).not.toBeInTheDocument();
        const button = within(row).getByRole('button', { name });
        expect(button).toHaveFocus();
        const { left, top, width, height } = button.getBoundingClientRect();
        const hit = button.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
        expect(button.contains(hit)).toBe(true);
      });
    }
    collection.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    await expect(within(community).queryByRole('link', { name: bookReviewTitles[3]! })).toBeNull();
    const more = within(community).getByRole('link', { name: m.subject_book_more_reviews() });
    await expect(rows.at(-1)!.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const region of [author, review])
      await expect(bar.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(within(author).getByRole('link', { name: bookAuthor.label })).toBeVisible();
    await expect(within(author).queryByRole('link', { name: bookCoauthor.label })).toBeNull();
    await expect(within(author).queryByRole('link', { name: bookIllustrator.label })).toBeNull();
    await expect(more).toHaveAttribute('href', subjectViewHref(work, getLocale(), 'reviews'));
    more.focus();
    await userEvent.keyboard('{Enter}');
    await atView(context, 'reviews');
    await expect(await canvas.findByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('');
    const short = (await canvas.findByRole('link', { name: bookReviewTitles[4]! })).closest('article')!;
    await waitFor(() => expect(within(short).getByText(m.disclosure_show_more(), { exact: true })).not.toBeVisible());
    const distribution = await waitFor(
      () => {
        const ratings = canvasElement.querySelector('[data-slot="work-ratings"]');
        expect(ratings).toHaveTextContent(formatCount.format(922));
        const chart = ratings!.querySelector<HTMLElement>('[data-slot="work-rating-distribution"]');
        expect(chart).toBeVisible();
        return chart!;
      },
      { timeout: 8_000 },
    );
    const buckets = within(distribution).getAllByRole('listitem');
    await expect(buckets).toHaveLength(10);
    for (const [index, count] of [5, 7, 19, 21, 47, 63, 84, 88, 208, 380].entries())
      await expect(buckets[index]).toHaveTextContent(formatCount.format(count));
  },
};
export const ReadingEditions: Story = {
  name: 'Choose a Japanese edition',
  parameters: {
    docs: {
      description: {
        story:
          'On page two of Editions, open the Web serial or bunko edition. Save a different chapter in each. The first printing has no hosted text. All three listings and checkpoints use local fixtures.',
      },
    },
  },
  render: () => <BookStory state="edition-reading" />,
};

export const EditionCoverage: Story = {
  name: 'Japanese editions · catalogue record and online chapters',
  parameters: {
    admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'],
    docs: {
      description: {
        story:
          'Select Japanese to find five editions across both pages. Compare the Web serial and bunko edition, or search inside these results from the header. The paperback lists 120 chapters in the catalogue. Open Reading options for its three hosted chapters and for the 80-chapter serial with five extra letters.',
      },
    },
  },
  render: () => <BookStory state="edition-coverage" view="editions" member={false} />,
};

async function findJapaneseEditions(canvasElement: HTMLElement) {
  await atView({ canvasElement }, 'editions');
  const canvas = within(canvasElement);
  const japanese = languageName('ja', getLocale())!;
  const sheet = await waitFor(() => {
    const trigger = canvas.queryByRole('button', { name: m.search_filters() });
    expect(trigger ?? canvas.queryByRole('button', { name: japanese })).toBeVisible();
    return trigger;
  });
  const body = within(canvasElement.ownerDocument.body);
  if (sheet) await userEvent.click(sheet);
  const surface = sheet ? within(await body.findByRole('dialog', { name: m.search_filters() })) : canvas;
  await userEvent.click(await surface.findByRole('button', { name: japanese }));
  if (sheet) await userEvent.click(surface.getByRole('button', { name: m.search_apply() }));
  // The three equal titles are all outside the first native window.
  await expect(await canvas.findByText('Web serial')).toBeVisible();
  await expect(await canvas.findByText('Bunko edition')).toBeVisible();
  await expect(canvas.getAllByRole('button', { name: m.literary_edition_reading() })).toHaveLength(5);
  return sheet;
}

export const EditionActions: Story = {
  ...EditionCoverage,
  name: 'Edition actions · copy, compare and inspect sources',
  play: async ({ canvasElement }) => {
    await atView({ canvasElement }, 'editions');
    const { menu } = await openEditionMenu(canvasElement, bookEditions[2]!.id);
    await expect(await menu.findByText(m.literary_edition_keep())).toBeVisible();
    await expect(menu.getByText(m.literary_edition_sources())).toBeVisible();
  },
};

export const EditionFilters: Story = {
  ...EditionCoverage,
  name: 'Filter all editions of one work',
  play: async ({ canvasElement }) => {
    const sheet = await findJapaneseEditions(canvasElement);
    if (sheet) {
      await userEvent.click(sheet);
      const body = within(canvasElement.ownerDocument.body);
      await expect(await body.findByRole('button', { name: languageName('ja', getLocale())! })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    }
  },
};

export const EditionSelection: Story = {
  ...EditionCoverage,
  name: 'Keep a hardback and the Web serial when clearing filters',
  play: async ({ canvasElement, canvas }) => {
    await atView({ canvasElement }, 'editions');
    await chooseEdition(canvasElement, bookEditions[2]!.id);
    const sheet = await findJapaneseEditions(canvasElement);
    await chooseEdition(canvasElement, atlasEditions[0].id);
    if (sheet) await userEvent.click(sheet);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: m.favorites_filter_clear() }));
    if (sheet) await userEvent.click(body.getByRole('button', { name: m.search_apply() }));
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.literary_edition_reading() })).toHaveLength(12));
    await expect(canvas.queryByText('Web serial')).toBeNull();
    await expect(canvas.getByText(m.literary_edition_added())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.literary_edition_view_compare() })).toBeEnabled();
    canvasElement.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
  },
};

export const EditionCrossPage: Story = {
  ...EditionCoverage,
  name: 'Compare a hardback on page one with a serial on page two',
  play: async ({ canvasElement, canvas }) => {
    await atView({ canvasElement }, 'editions');
    await chooseEdition(canvasElement, bookEditions[2]!.id);
    const next = await canvas.findByRole('link', nativePage(2));
    await expect(linkHref(next)).not.toContain(bookEditions[2]!.id);
    await userEvent.click(next);
    await chooseEdition(canvasElement, atlasEditions[0].id);
    await expect(canvas.getByRole('link', nativePage(1))).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: m.literary_edition_selection({ count: 2, maximum: 3 }) }),
    ).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.literary_edition_view_compare() })).toBeEnabled();
    canvasElement.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
  },
};

export const EditionComparison: Story = {
  ...EditionCoverage,
  name: 'Compare the Web serial and the bunko edition',
  play: async ({ canvasElement }) => {
    await findJapaneseEditions(canvasElement);
    const dialog = within(
      await compareEditions(
        canvasElement,
        atlasEditions.slice(0, 2).map(({ id }) => id),
      ),
    );
    for (const index of [12, 1] as const)
      await waitFor(() => expect(dialog.getByText(editionSpecs[index][4])).toBeVisible());
  },
};

export const EditionSearchReturn: Story = {
  ...EditionCoverage,
  name: 'Interaction · restore the second page and refine the entire work',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { canvasElement, canvas } = context;
    await atView(context, 'editions');
    const search = () =>
      canvas.findByRole('searchbox', { name: (name) => name.includes(bookSummary(book.id, getLocale()).label.value) });
    await userEvent.type(await search(), 'Atlas{Enter}');
    const second = [m.search_window_next(), m.library_window_number({ page: 2 }), m.subject_editions()].join(' · ');
    await userEvent.click(await canvas.findByRole('button', { name: second }));
    await chooseEdition(canvasElement, bookEditions[6]!.id);
    const printing = () => canvas.findByRole('link', { name: /French translation/ });
    await userEvent.click(await printing());
    await expect(await canvas.findByRole('heading', { level: 1, name: /French translation/ })).toBeVisible();
    await historyTo(context, 'back', 'editions');
    const returned = await printing();
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(await search()).toHaveValue('Atlas');
    await expect(await canvas.findByText(m.literary_edition_added())).toBeVisible();
    await findJapaneseEditions(canvasElement);
    await expect(canvas.queryByRole('navigation', { name: m.subject_editions() })).toBeNull();
    await chooseEdition(canvasElement, atlasEditions[1].id);
    await expect(canvas.getByRole('button', { name: m.literary_edition_view_compare() })).toBeEnabled();
  },
};

function savedEditions() {
  const release = prepareBookShowcase('edition-reading');
  const close = prepareEditionChapters();
  return () => {
    close();
    release();
  };
}

export const SavedEditions: Story = {
  name: 'Saved passage in the bunko edition without a shelf entry',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={subjectViewHref({ id: atlasEditions[1].id, label: book.label }, getLocale(), 'overview')}
      prepareFixture={savedEditions}
    />
  ),
  play: async ({ canvas }) => {
    const direct = await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    await expect(direct).toHaveAccessibleDescription(/帰港/);
    await expect(direct).toHaveAttribute('hreflang', 'ja');
    await expect(direct).toHaveAttribute('href', expect.stringContaining('subject=' + atlasEditions[1].id));
  },
};

export const EditionReadingReturn: Story = {
  ...ReadingEditions,
  name: 'Interaction · two editions with a chapter of the same name',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByText(m.literary_edition_choose()));
    await userEvent.click(await canvas.findByRole('link', nativePage(2)));
    const row = async (description: string) => {
      const detail = await canvas.findByText(description);
      return within(detail.closest('li')!);
    };
    const choose = async (description: string) => {
      const item = await row(description);
      await userEvent.click(item.getByRole('button', { name: m.literary_edition_reading() }));
      return item;
    };
    const saveAndReturn = async (description: string) => {
      await openReaderPanel(canvasElement, 'checkpoint-panel');
      await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() }));
      await canvas.findByText(m.book_reader_checkpoint_saved());
      await userEvent.click(canvas.getByRole('link', { name: m.literary_edition_compare_change() }));
      const item = await row(description);
      await waitFor(() => expect(item.getByRole('link', { name: book.label + ' · ' + description })).toHaveFocus());
    };
    const serial = await choose('Web serial');
    const read = await serial.findByRole('link', { name: m.book_subject_read() });
    const checkNext = serial.getByRole('button', { name: m.literary_edition_check_next() });
    const nextOptions = (await row('Bunko edition')).getByRole('button', { name: m.literary_edition_reading() });
    await userEvent.click(checkNext);
    await expect(nextOptions).toHaveAttribute('aria-expanded', 'true');
    await expect(read).toBeVisible();
    checkNext.focus();
    await userEvent.keyboard('{Enter}');
    await expect(nextOptions).toHaveFocus();
    await expect(nextOptions).toHaveAttribute('aria-expanded', 'true');
    const start = new URL(linkHref(read), window.location.origin);
    await expect(start.searchParams.get('subject')).toBe(atlasEditions[0].id);
    await userEvent.click(read);
    await canvas.findByText(/ソラは空白の地図/);
    await saveAndReturn('Web serial');

    const bunko = await choose('Bunko edition');
    await userEvent.click(await bunko.findByRole('link', { name: m.literary_edition_online_contents() }));
    await canvas.findByRole('link', { name: /番外編/ });
    const last = await canvas.findByRole('link', { name: /出発/ });
    const end = new URL(linkHref(last), window.location.origin);
    await expect(end.searchParams.get('subject')).toBe(atlasEditions[1].id);
    await userEvent.click(last);
    await canvas.findByText(/父の手紙を折って/);
    await saveAndReturn('Bunko edition');

    for (const [label, target] of [
      ['Web serial', start],
      ['Bunko edition', end],
    ] as const) {
      const item = await choose(label);
      const resume = await item.findByRole('link', { name: m.book_reader_checkpoint_resume() });
      await expect(resume).toHaveAccessibleDescription(expect.stringContaining(label));
      await expect(within(resume).getByText('出発')).toBeVisible();
      const saved = new URL(linkHref(resume), window.location.origin);
      await expect(saved.pathname).toBe(target.pathname);
      for (const field of ['subject', 'release', 'occurrence', 'bodyRevision', 'bodyLanguage', 'bodySha256'])
        await expect(saved.searchParams.get(field)).toBe(target.searchParams.get(field));
    }
    const print = await choose('First printing');
    await print.findByText(m.literary_edition_unconfirmed());
    await expect(print.queryByRole('link', { name: m.book_subject_read() })).toBeNull();
  },
};

export const EditionOverviewReturn: Story = {
  name: 'Interaction · return from a chapter to the chosen edition by keyboard',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory state="edition-reading" view="editions" member={false} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('link', nativePage(2)));
    const serial = within((await canvas.findByText('Web serial')).closest('li')!);
    await userEvent.click(serial.getByRole('link', { name: book.label + ' · Web serial' }));
    const read = await canvas.findByRole('link', { name: m.book_subject_read() });
    read.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(/ソラは空白の地図/);
    const back = await canvas.findByRole('link', { name: m.book_reader_back_to_edition() });
    await expect(new URL(linkHref(back), window.location.origin).pathname.split('/')[3]).toBe(atlasEditions[0].id);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const title = await canvas.findByRole('heading', { level: 1, name: book.label });
    const returned = await canvas.findByRole('link', { name: m.book_subject_read() });
    const chapter = new URL(linkHref(returned), window.location.origin);
    await expect(chapter.searchParams.get('subject')).toBe(atlasEditions[0].id);
    await waitFor(() => expect([title, returned]).toContain(title.ownerDocument.activeElement));
  },
};

export const Editions: Story = {
  name: 'Editions and translations',
  render: () => <BookStory view="editions" />,
  play: async (context) => {
    await atView(context, 'editions');
    await expect(
      await within(context.canvasElement).findByRole('link', { name: bookEditions[0]!.labels.en! }),
    ).toBeVisible();
  },
};
export const Contents: Story = {
  parameters: { __id: 'book-works-the-atlas-of-borrowed-days--contents' },
  render: () => <BookStory view="contents" />,
  play: (context) => atView(context, 'contents'),
};
export const EditionContents: Story = {
  name: 'Edition contents · two online chapters',
  render: () => (
    <BookStory
      state="edition-reading"
      subject="serial"
      view="contents"
      fragment={bookContentsChaptersFragment}
      member={false}
    />
  ),
};
export const Credits: Story = {
  render: () => <BookStory view="credits" />,
  play: async (context) => {
    await atView(context, 'credits');
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Illustrator' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Cartographer' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Lettering' })).toBeVisible();
    await expect(canvasElement.querySelectorAll('[data-slot="relation-stream"]')).toHaveLength(2);
    const groups = canvasElement.querySelectorAll('[data-slot="credit-role"]');
    await expect(groups).toHaveLength(5);
    await expect(Array.from(groups, (group) => group.querySelector('h2')?.textContent).slice(1, 4)).toEqual([
      'Illustrator',
      'Cartographer',
      'Lettering',
    ]);
    await expect(canvasElement.querySelector('[data-credit-stream] [data-slot="continue-group"]')).toBeNull();
    await expect(canvasElement.querySelector('[data-credit-stream] a[href*="/value?"]')).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Iris Bell' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Hana Mori' })).toBeNull();
    await expect(canvas.queryByText(m.subject_relation_empty_page())).toBeNull();
    const ada = canvas.getByRole('link', { name: 'Ada Finch' }).closest('article')!;
    await expect(ada.querySelector('[data-property="wdt:P1932"]')).toBeNull();
    const tomas = canvas.getByRole('link', { name: 'Tomás Reyes' }).closest('article')!;
    await expect(tomas.querySelector('[data-property="wdt:P1932"]')).toHaveTextContent('T. Reyes');
    await expect(canvasElement.querySelector('article [data-property="schema:position"]')).toBeNull();
  },
};

export const CreditOrder: Story = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { canvasElement } = context;
    const link = canvasElement.querySelector<HTMLAnchorElement>('[data-slot="subject-creators"] > a')!;
    await userEvent.click(link);
    await atView(context, 'credits');
    const sort = () =>
      within(canvasElement).findByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) });
    const authorOrder = () =>
      Array.from(
        canvasElement.querySelectorAll('[data-slot="relation-stream"] [data-slot="cover-card-title"]'),
        (title) => title.textContent,
      ).filter((name) => name === bookAuthor.label || name === bookCoauthor.label);
    const original = [bookAuthor.label, bookCoauthor.label];
    await expect(authorOrder()).toEqual(original);
    const portraitRow = canvasElement.querySelector<HTMLElement>(
      '[data-slot="credit-role"] [data-slot="cover-card"]:has([data-slot="cover"])',
    )!;
    await expect(portraitRow.scrollWidth).toBeLessThanOrEqual(portraitRow.clientWidth + 1);
    await chooseSortOption(await sort(), m.people_names_label());
    await waitFor(() => expect(authorOrder()).toEqual([...original].reverse()));
    await chooseSortOption(await sort(), m.sort_descending());
    await waitFor(() => expect(authorOrder()).toEqual(original));
    await chooseSortOption(await sort(), m.work_cast_original_order());
    await waitFor(() => expect(authorOrder()).toEqual(original));
  },
};

export const EditionCredits: Story = {
  render: () => <BookStory subject="edition" view="credits" />,
  play: async (context) => {
    await atView(context, 'credits');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: bookTranslator.label })).toBeVisible();
    await expect(canvas.getByRole('link', { name: bookPublisher.label })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: bookAuthor.label })).toBeNull();
  },
};
export const Relations: Story = {
  render: () => <BookStory view="relations" />,
  play: async (context) => {
    await atView(context, 'relations');
    await expect(await within(context.canvasElement).findByText(m.work_parts_overview())).toBeVisible();
  },
};
export const Discussion: Story = {
  render: () => <BookStory view="discussion" />,
  play: async (context) => {
    await atView(context, 'discussion');
    await expect(
      await within(context.canvasElement).findByRole('link', { name: bookDiscussionTitles[0]! }),
    ).toBeVisible();
  },
};
export const EditionDiscussion: Story = {
  name: 'Edition discussion · linked posts and a dedicated Realm',
  render: () => <BookStory subject="edition" view="discussion" />,
};
export const Lists: Story = { render: () => <BookStory view="lists" />, play: (context) => atView(context, 'lists') };
export const Details: Story = {
  render: () => <BookStory view="details" />,
};
export const DetailsInteraction: Story = {
  ...Details,
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async (context) => {
    await atView(context, 'details');
    const page = context.canvasElement;
    const creation = page.querySelector<HTMLElement>('#detail-creation')!;
    const author = within(creation).getByRole('link', { name: bookSummary(bookAuthor.id, getLocale()).label.value });
    await expect(author).toBeVisible();
    await expect(author.closest('dd')!.querySelector('dl')).toBeNull();
    const credits = page.querySelector<HTMLElement>('#detail-credits')!;
    const contributors = within(credits);
    await expect(contributors.getByText(m.subject_credit_contributors(), { selector: 'dt' })).toBeVisible();
    const names = [...credits.querySelectorAll('[data-slot="fact-value"]')].map(
      (row) => row.querySelector('a')?.textContent,
    );
    await expect(names.slice(0, 5)).toEqual([
      bookIllustrator.label,
      'Ada Finch',
      'Tomás Reyes',
      'Hana Mori',
      'Noor Saleh',
    ]);
    const ada = contributors.getByRole('link', { name: 'Ada Finch' }).closest('dd')!;
    await expect(ada.querySelector('dt')).toHaveTextContent(m.subject_credit_role());
    await expect(ada.querySelector('[data-property="wdt:P3831"] dd a')).toHaveTextContent('Cartographer');
    await expect(ada.querySelector('[data-property="wdt:P1932"]')).toBeNull();
    const alias = contributors
      .getByRole('link', { name: 'Tomás Reyes' })
      .closest('dd')!
      .querySelector('[data-property="wdt:P1932"]')!;
    await expect(alias.querySelector('dt')).toHaveTextContent(m.subject_credit_named());
    await expect(alias.querySelector('dd')).toHaveTextContent('T. Reyes');
    await expect(page.querySelector('[data-slot="subject-facts"] [data-property="schema:position"]')).toBeNull();
    await expect(contributors.queryByRole('link', { name: 'Hana Mori' })).toBeNull();
    await expect(page.querySelector('#detail-setting')).toHaveTextContent('Lantern Harbour');
    await expect(page.querySelector('#detail-impact')).toHaveTextContent('North Pier Illustration Prize');
    const history = page.querySelector<HTMLElement>('#detail-history')!;
    const prose = within(history).getByText(/new foldout map of the harbour/);
    await expect(prose).toBeVisible();
    const entry = page.querySelector('[data-slot="subject-encyclopedia"]')!;
    await expect(
      entry.querySelector(
        'a[href*="/authored?"], a[href*="/edit?"], a[href*="/value?"], [data-slot="subject-bibliography"]',
      ),
    ).toBeNull();
    await expect(page.querySelectorAll('[data-slot="subject-bibliography"]')).toHaveLength(1);
    const citation = prose.closest('[data-slot="fact-row"]')!.querySelector<HTMLAnchorElement>('dt sup a')!;
    const reference = page.querySelector<HTMLElement>(citation.getAttribute('href')!)!;
    await expect(reference.closest('[data-slot="subject-sources"]')).toBeVisible();
    await expect(reference.querySelector(`a[href="${bookSource}"]`)).toBeVisible();
    await userEvent.click(reference.querySelector('summary')!);
    const uses = await within(reference).findAllByRole('link', { name: m.sources_view_fact() });
    await expect(uses.map(linkHref)).toContain('#' + prose.closest('dd')!.id);
    await expect(
      await within(context.canvasElement).findByRole('link', { name: 'Lantern Quay bibliography' }),
    ).toBeVisible();
  },
};
async function editionWorkLink(context: Context) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const edition = bookSummary(bookEditions[2]!.id, getLocale());
  await expect(await canvas.findByRole('heading', { level: 1, name: edition.label.value })).toBeVisible();
  const workTitle = bookSummary(book.id, getLocale()).label.value;
  const publication = context.canvasElement.querySelector('[data-slot="book-publication"]')!;
  const length = context.canvasElement.querySelector('[data-slot="book-length"]')!;
  await expect(length).toHaveTextContent(
    m.book_overview_characters({ count: new Intl.NumberFormat(getLocale()).format(687300) }),
  );
  await expect(length).not.toHaveTextContent(
    m.book_overview_words({ count: new Intl.NumberFormat(getLocale()).format(128400) }),
  );
  await expect(publication).toHaveTextContent(editionSpecs[2][4]);
  await expect(publication.querySelector('time')).toHaveAttribute('datetime', editionSpecs[2][2]);
  const workLink = await canvas.findByRole('link', { name: workTitle });
  await expect(workLink).toBeVisible();
  const address = new URL(linkHref(workLink), window.location.origin);
  await expect(address.pathname.split('/')[3]).toBe(book.id);
  await expect(address.searchParams.get('realm')).toBe(bookRealm);
  return workLink;
}

export const EditionReturn: Story = {
  name: 'Edition → same Book',
  render: () => <BookStory subject="edition" realm />,
  play: async (context) => {
    await editionWorkLink(context);
  },
};
export const SectionRetry: Story = {
  name: 'Independent editions failure and retry',
  render: () => <BookStory state="failure" view="editions" />,
  play: async (context) => {
    await atView(context, 'editions');
    await expect(
      await within(context.canvasElement).findByRole('link', { name: m.subject_section_retry() }),
    ).toBeVisible();
  },
};
export const TabNavigationInteraction: Story = {
  name: 'Interaction · switch panels and follow Details and Editions from the book',
  render: () => <BookStory />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const frameUrl = window.location.href;
    await bookReady(context);
    const lead = context.canvasElement.querySelector('[data-book-lead]')!;
    const bar = tabs(context.canvasElement);
    await expect(lead.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(bar.querySelector('[data-view="details"]')).toBeNull();
    await expect(bar.querySelectorAll('[role="tab"] [data-slot="count"]')).toHaveLength(0);
    await expect(bar.querySelector('[role="tab"][data-view="reviews"]')).toBeNull();
    await expect(bar.querySelector('a[data-view="reviews"]')).toHaveAttribute(
      'href',
      expect.stringContaining('/reviews'),
    );
    let contents: Element | null = null;
    for (const view of ['contents', 'classification', 'relations', 'contents', 'overview'] as const) {
      await visit(context, view);
      if (view === 'contents') {
        const formats = context.canvasElement.querySelector('[data-slot="book-contents-formats"]');
        if (contents) await expect(formats).toBe(contents);
        else contents = formats;
        await expect(contents).toBeVisible();
      }
      if (view === 'classification') {
        const panel = context.canvasElement.querySelector('[data-slot="subject-concept-tags"]')!;
        await expect(panel.querySelector('[data-tag-action="browse"]')).toBeVisible();
        await expect(context.canvasElement.querySelectorAll('#work-tags')).toHaveLength(1);
      }
      if (view === 'relations') {
        const canvas = within(context.canvasElement);
        await userEvent.click(await canvas.findByText(m.work_parts_overview()));
        const editor = await canvas.findByRole('link', { name: m.work_parts_link() });
        await expect(linkHref(editor)).toContain('/relation-edit?property=');
        await waitFor(() =>
          expect(
            context.canvasElement.querySelector('[data-slot="book-related-works"][id^="detail-relations-"]'),
          ).toHaveTextContent(bookSummary(sideStories[0]!.id, getLocale()).label.value),
        );
      }
      await expect(context.canvasElement.querySelector('[data-book-lead]')).toBe(lead);
      await expect(bar.querySelector(`[data-view="${view}"]`)).toHaveAttribute('aria-selected', 'true');
      await expect(window.location.href).toBe(frameUrl);
    }
    for (const id of ['literary-reader', 'related-works', 'detail-relations-related-works']) {
      await expect(context.canvasElement.querySelectorAll('#' + id)).toHaveLength(1);
    }
    const destination = (view: 'details' | 'editions') =>
      context.canvasElement.querySelector<HTMLElement>(
        `[data-book-lead] [data-slot="overview-fact-links"] [data-view="${view}"]`,
      )!;
    destination('details').focus();
    await userEvent.keyboard('{Enter}');
    await atView(context, 'details');
    await historyTo(context, 'back', 'overview');
    await userEvent.click(destination('editions'));
    await atView(context, 'editions');
    await visit(context, 'overview');
    await historyTo(context, 'back', 'editions');
    await historyTo(context, 'forward', 'overview');
    await expect(window.location.href).toBe(frameUrl);
  },
};
export const EditionsPaginationInteraction: Story = {
  name: 'Interaction · editions continuation and Back',
  render: () => <BookStory view="editions" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: bookEditions[2]!.labels.en! })).toBeVisible();
    const next = await canvas.findByRole('link', nativePage(2));
    const cursor = new URL(linkHref(next), window.location.origin).searchParams.get('cursor');
    await expect(cursor).toMatch(/^book-window-/);
    await userEvent.click(next);
    await expect(await canvas.findByRole('link', { name: bookEditions[14]!.labels.en! })).toBeVisible();
    await historyTo(context, 'back', 'editions');
    await expect(await canvas.findByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
  },
};
export const EditionsComparisonInteraction: Story = {
  name: 'Interaction · compare editions from a later page',
  render: () => <BookStory view="editions" state="stale-edition-work" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    const next = await canvas.findByRole('link', nativePage(2));
    const cursor = new URL(linkHref(next), window.location.origin).searchParams.get('cursor');
    await expect(cursor).toMatch(/^book-window-/);
    await userEvent.click(next);

    const editions = [bookEditions[12]!, bookEditions[13]!, staleComparisonEdition];
    await canvas.findByRole('link', { name: editions[0]!.labels.en! });
    const filters = within(await canvas.findByRole('group', { name: m.favorites_filter_page() }));
    await userEvent.click(filters.getByRole('button', { name: m.search_filters() }));
    const sheet = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_filters() }),
    );
    await userEvent.click(await sheet.findByRole('button', { name: '2024' }));
    await userEvent.click(await sheet.findByRole('button', { name: editionFormats[2]!.labels[getLocale()] }));
    await userEvent.click(sheet.getByRole('button', { name: m.search_apply() }));
    await waitFor(() => expect(canvas.queryByRole('link', { name: staleComparisonEdition.labels.en! })).toBeNull());
    await expect(canvas.getByRole('link', { name: editions[0]!.labels.en! })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: editions[1]!.labels.en! })).toBeNull();
    await expect(filters.getByRole('status')).toHaveTextContent(m.favorites_filter_count({ shown: 1, total: 3 }));
    await userEvent.click(filters.getByRole('button', { name: m.favorites_filter_clear() }));
    const region = await compareEditions(
      context.canvasElement,
      editions.map(({ id }) => id),
    );
    const results = within(region);

    for (const index of [12, 13] as const) {
      const edition = bookEditions[index]!;
      const title = edition.labels.en!;
      const column = within(results.getByRole('heading', { name: title }).closest('article')!);
      await expect(await column.findByText(editionSpecs[index][4], { exact: true })).toBeVisible();
      await expect(column.getByText(bookPublisher.label, { exact: true })).toBeVisible();
      const link = column.getByRole('link', { name: title });
      const address = new URL(linkHref(link), window.location.origin);
      await expect(address.pathname.split('/')[3]).toBe(edition.id);
      const returning = new URL(viaAddress(address), window.location.origin);
      await expect(returning.pathname).toContain(`/subjects/${book.id}/`);
      await expect(returning.searchParams.get('cursor')).toBe(cursor);
      await expect(returning.searchParams.get('focus')).toContain(edition.statements['schema:exampleOfWork']![0]!.id);
    }

    const staleTitle = staleComparisonEdition.labels.en!;
    const stale = results.getByRole('heading', { name: staleTitle }).closest('article')!;
    const withheld = within(stale);
    await expect(await withheld.findByText(m.literary_edition_compare_unavailable())).toBeVisible();
    await expect(stale.querySelector('dl')).toBeNull();
    await expect(withheld.queryByRole('link', { name: staleTitle })).toBeNull();
    const options = results.getAllByRole('button', { name: m.literary_edition_reading() });
    await expect(options).toHaveLength(2);
    await userEvent.click(options[0]!);
    await userEvent.click(options[1]!);
    await expect(options[0]).toHaveAttribute('aria-expanded', 'true');
    options[0]!.focus();
    await userEvent.keyboard(' ');
    await expect(options[0]).toHaveFocus();
    await expect(options[0]).toHaveAttribute('aria-expanded', 'false');
    await expect(options[1]).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(results.getByRole('tab', { name: m.book_contents_chapters() }));
    const table = within(await results.findByRole('table', { name: m.book_contents_chapters() }));
    await expect(table.getByRole('link', { name: editions[0]!.labels.en! })).toBeVisible();
    const staleIndex = table.getByRole('heading', { name: staleTitle }).closest('th')!;
    await expect(within(staleIndex).getByText(m.literary_edition_compare_unavailable())).toBeVisible();
    await expect(region.querySelector(`a[data-holder="${staleComparisonEdition.id}"]`)).toBeNull();
    await userEvent.click(results.getByRole('button', { name: m.literary_edition_back_to_list() }));
    await waitFor(() => expect(canvas.getAllByText(m.literary_edition_added())).toHaveLength(3));
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await expect(canvas.queryByRole('button', { name: m.literary_edition_view_compare() })).toBeNull();
  },
};
export const NestedContentsReturnInteraction: Story = {
  name: 'Interaction · nested contents item and exact return',
  render: () => <BookStory view="contents" />,
  tags: ['!dev', 'interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Summary: Three released catalogue Parts group the 15 synthetic interludes; opening an item preserves the exact originating Book address.',
      },
    },
  },
  play: async (context) => {
    await atView(context, 'contents');
    const canvas = within(context.canvasElement);
    const part = bookParts[0]!;
    const partLabel = part.labels.en!;
    const interludeLabel = bookContents[0]!.labels.en!;
    await userEvent.click(await canvas.findByRole('link', { name: partLabel }));
    await expect(await canvas.findByRole('heading', { level: 1, name: partLabel })).toBeVisible();
    await visit(context, 'contents');

    const item = await canvas.findByRole('link', { name: interludeLabel });
    const statement = bookContents[0]!.statements['wdt:P361']![0]!;
    const row = item.closest('li')!;
    const itemHref = linkHref(item);
    const returnHref = viaAddress(new URL(itemHref, window.location.origin));
    const itemReturn = new URL(returnHref, window.location.origin);
    await expect(row).toHaveTextContent(bookStoryLabels.bookType!);
    await expect(row).toHaveAttribute('data-statement-id', statement.id);
    await expect(itemReturn.pathname).toBe(subjectViewHref({ id: part.id, label: partLabel }, getLocale(), 'contents'));
    await expect(itemReturn.searchParams.get('node')).toBe('parts');
    await expect(itemReturn.searchParams.get('streamProperty')).toBe('wdt:P361');
    await expect(itemReturn.searchParams.get('streamDirection')).toBe('inverse');
    await expect(itemReturn.searchParams.get('focus')).toBe(`parts:${statement.id}`);
    await expect(itemReturn.hash).toBe('#literary-reader');

    await userEvent.click(item);
    await expect(await canvas.findByRole('heading', { level: 1, name: interludeLabel })).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.recording_reader_return() });
    await expect(back).toHaveAttribute('href', returnHref);
    await userEvent.click(back);
    await atView(context, 'contents');
    await expect(canvas.getByRole('heading', { level: 1, name: m.subject_contents() })).toBeVisible();
    const frame = context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-frame"]')!;
    await expect(within(frame).getByRole('link', { name: partLabel })).toBeVisible();
    const restored = await canvas.findByRole('link', { name: interludeLabel });
    await expect(restored).toHaveAttribute('href', itemHref);
    await expect(restored.closest('li')!).toHaveAttribute('data-statement-id', statement.id);
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(
      context.canvasElement.querySelectorAll('[data-slot="literary-window"][data-node="parts"] li[data-statement-id]'),
    ).toHaveLength(5);

    await historyTo(context, 'back', 'overview');
    await expect(await canvas.findByRole('heading', { level: 1, name: interludeLabel })).toBeVisible();
    await historyTo(context, 'back', 'overview');
    await expect(await canvas.findByRole('heading', { level: 1, name: partLabel })).toBeVisible();
    await historyTo(context, 'back', 'contents');
    await expect(await canvas.findByRole('link', { name: partLabel })).toBeVisible();
  },
};
export const EditionReturnInteraction: Story = {
  name: 'Interaction · edition → same Book → edition',
  render: () => <BookStory subject="edition" realm />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const frameUrl = window.location.href;
    const canvas = within(context.canvasElement);
    const workTitle = bookSummary(book.id, getLocale()).label.value;
    const editionTitle = bookSummary(bookEditions[2]!.id, getLocale()).label.value;
    const workLink = await editionWorkLink(context);
    const details = within(await openBookDetails(context));
    await expect(await details.findByText(new RegExp(`^${bookStoryLabels.translator!}$`, 'i'))).toBeVisible();
    await expect(await details.findByText(new RegExp(`^${bookStoryLabels.publisher!}$`, 'i'))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-slot="book-more-actions"] button')).toHaveFocus(),
    );
    await userEvent.click(workLink);
    await bookReady(context);
    await visit(context, 'editions');
    const edition = await canvas.findByRole('link', { name: editionTitle });
    await expect(edition).not.toHaveAttribute('target', '_blank');
    const editionHref = linkHref(edition);
    const destination = new URL(editionHref, window.location.origin);
    const returnHref = viaAddress(destination);
    await expect(destination.pathname.split('/')[3]).toBe(bookEditions[2]!.id);
    await expect(destination.searchParams.get('realm')).toBe(bookRealm);
    await userEvent.click(edition);
    await expect(await canvas.findByRole('heading', { level: 1, name: editionTitle })).toBeVisible();
    await historyTo(context, 'back', 'editions');
    const view = within(await canvas.findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: m.subject_editions() })).toBeVisible();
    await expect(view.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await expect(
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-header"]')!).getByRole('link', {
        name: workTitle,
      }),
    ).toBeVisible();
    await expect(await view.findByRole('link', { name: editionTitle })).toHaveAttribute('href', editionHref);
    window.history.forward();
    await expect(await canvas.findByRole('heading', { level: 1, name: editionTitle })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: m.recording_reader_return() })).toHaveAttribute(
      'href',
      returnHref,
    );
    await expect(window.location.href).toBe(frameUrl);
  },
};
export const SectionRetryInteraction: Story = {
  name: 'Interaction · editions retry and independent reviews',
  render: () => <BookStory state="failure" view="editions" />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.subject_section_retry() }));
    await expect(await canvas.findByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await visit(context, 'reviews');
    await expect(await canvas.findByRole('heading', { name: 'A city worth getting lost in' })).toBeVisible();
  },
};
