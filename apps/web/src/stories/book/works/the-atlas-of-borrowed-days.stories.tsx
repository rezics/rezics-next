import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { View } from '@rezics/composition';
import {
  book,
  bookAuthor,
  bookCoauthor,
  bookIllustrator,
  bookContents,
  bookEditions,
  bookParts,
  bookPublisher,
  bookStoryLabels,
  bookSummary,
  bookRealm,
  editionSpecs,
} from '../../../kernel/fixtures/book-showcase';
import { bookDiscussionTitles, bookReviewTitles, staleComparisonEdition } from '../../../kernel/fake/book-showcase';
import { bookRatingText } from '../../../features/pages/book-rating-stars';
import { standardRatingQuestion } from '../../../kernel/fake/ratings';
import { atlasShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { subjectViewHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { BookStory, atView, bookReady, tabs } from '../../support/book-showcase-story';
import { pageReady } from '../../page';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';

const meta = {
  title: 'Book/Works/The Atlas of Borrowed Days',
  id: 'pages-library-books',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A generated work for testing permissions, native pagination and recovery. Three catalogue Parts group fifteen interludes. Use the explicitly named interaction stories for scripted navigation and readback.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Context = { canvasElement: HTMLElement };
const supportedViews: View[] = [
  'overview',
  'editions',
  'contents',
  'characters',
  'credits',
  'relations',
  'reviews',
  'discussion',
  'lists',
  'details',
];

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

async function visit(context: Context, view: View) {
  const link = tabs(context.canvasElement).querySelector<HTMLAnchorElement>(`a[data-view="${view}"]`)!;
  const overflow = link.closest('details');
  if (overflow && !overflow.open) await userEvent.click(overflow.querySelector('summary')!);
  await userEvent.click(link);
  await atView(context, view);
}
async function historyTo(context: Context, direction: 'back' | 'forward', view: View) {
  window.history[direction]();
  await atView(context, view);
}

export const Home: Story = {
  parameters: {
    reportPreview: true,
    docs: { description: { story: 'Reviewer totals, tags and following are local Storybook samples.' } },
  },
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { canvasElement } = context;
    const lead = canvasElement.querySelector('[data-book-lead]')!;
    const canvas = within(canvasElement);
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
    const state = await actions.findByRole('combobox', { name: m.library_subject_entry() }, { timeout: 8000 });
    const collection = await actions.findByRole(
      'button',
      { name: m.library_subject_add_collection() },
      { timeout: 8000 },
    );
    await expect(state).toBeEnabled();
    await expect(collection).toBeEnabled();
    await expect(await actions.findByRole('link', { name: bookRatingText(8.5, getLocale()) })).toHaveAttribute(
      'href',
      '#book-ratings-and-reviews',
    );
    const hosted = canvas.getByRole('link', { name: m.book_reader_open_books() });
    await expect(hosted).toBeVisible();
    const hostedAddress = new URL(linkHref(hosted), window.location.href);
    await expect(hostedAddress.searchParams.get('workReturn')).toEqual(expect.stringContaining(book.id));

    const details = lead.querySelector<HTMLDetailsElement>('[data-slot="book-details-disclosure"]')!;
    await expect(details).not.toHaveAttribute('open');
    await userEvent.click(within(details).getByText(m.subject_book_details_more(), { exact: true }));
    const editions = details.querySelector<HTMLElement>('[data-slot="subject-list"]')!;
    await expect(within(editions).getByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await userEvent.click(within(details).getByText(m.subject_book_details_fewer(), { exact: true }));
    await expect(details).not.toHaveAttribute('open');
    const bar = tabs(canvasElement);
    await expect(lead).not.toContainElement(bar);
    await expect(bar.querySelector('[data-view="overview"]')).toHaveAttribute('aria-current', 'page');
    const author = canvas.getByRole('region', { name: m.subject_about_author() });
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const rows = within(community).getAllByRole('article');
    await expect(rows).toHaveLength(10);
    await expect(within(community).getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('');
    await expect(community.querySelector('[data-slot="book-review-window"]')).toHaveTextContent(
      m.subject_book_review_window({ first: '1', last: '10', count: '181' }),
    );
    await expect(community.querySelector('details[open]')).toBeNull();
    const review = within(rows[0]!).getByRole('link', { name: bookReviewTitles[0]! });
    const marks = rows[0]!.querySelector('[data-slot="review-score"]');
    const formatCount = new Intl.NumberFormat(getLocale());
    await waitFor(() => expect(marks).toHaveTextContent(`${formatCount.format(3.5)} / ${formatCount.format(5)}`));
    const profile = rows[0]!.querySelector<HTMLElement>('[data-slot="community-native-author"]')!;
    await expect(within(profile).getByRole('link', { name: atlasShowcaseReviewer.displayName })).toBeVisible();
    await expect(
      within(profile).getByRole('button', { name: `${m.library_follow()}: ${atlasShowcaseReviewer.displayName}` }),
    ).toBeVisible();
    await expect(profile.querySelector('[data-slot="avatar"]')?.getBoundingClientRect().width).toBeCloseTo(44);
    const portal = within(canvasElement.ownerDocument.body);
    // Both reviews have personal actions. Only the first supplies current reporting advice.
    for (const [index, row] of rows.slice(0, 2).entries()) {
      const trigger = await within(row).findByRole('button', { name: m.report_more() });
      await expect(trigger.closest('[data-slot="feed-action-bar"]')).toContainElement(trigger);
      trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
      await userEvent.click(trigger);
      const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
      const menu = await portal.findByRole(sheet ? 'dialog' : 'menu', { name: m.report_more() });
      const items = within(menu);
      const role = sheet ? 'button' : 'menuitem';
      await waitFor(() => {
        for (const name of [m.report_copy(), m.favorites_heading(), m.thread_watch_watch()])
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
        const button = within(row).getByRole('button', { name: m.report_more() });
        expect(button).toHaveFocus();
        const { left, top, width, height } = button.getBoundingClientRect();
        const hit = button.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
        expect(button.contains(hit)).toBe(true);
      });
    }
    state.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    const short = within(rows[4]!);
    await waitFor(() => expect(short.getByText(m.disclosure_show_more(), { exact: true })).not.toBeVisible());
    await expect(within(rows[7]!).getByRole('button', { name: m.subject_spoiler_show() })).toBeVisible();
    const more = within(community).getByRole('link', { name: m.subject_book_more_reviews() });
    await expect(rows[9]!.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const distribution = await waitFor(
      () => {
        const ratings = community.querySelector('[data-slot="work-ratings"]');
        expect(ratings).toHaveTextContent(formatCount.format(922));
        const chart = ratings!.querySelector<HTMLElement>('[data-slot="work-rating-distribution"]');
        expect(chart).toBeVisible();
        return chart!;
      },
      { timeout: 8_000 },
    );
    const buckets = within(distribution).getAllByRole('listitem');
    await expect(buckets).toHaveLength(5);
    for (const [index, count] of [380, 346, 131, 47, 18].entries())
      await expect(buckets[index]).toHaveTextContent(formatCount.format(count));

    for (const region of [author, review])
      await expect(bar.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(within(author).getByRole('link', { name: bookAuthor.label })).toBeVisible();
    await expect(within(author).queryByRole('link', { name: bookCoauthor.label })).toBeNull();
    await expect(within(author).queryByRole('link', { name: bookIllustrator.label })).toBeNull();
  },
};
export const CommunityReviewDisclosure: Story = {
  name: 'Interaction · read the rest of a community review',
  tags: ['interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const community = await canvas.findByRole('region', { name: m.subject_book_community_reviews() });
    const [first, second] = within(community).getAllByRole('article');
    const row = within(first!);
    const detail = first!.querySelector<HTMLDetailsElement>('[data-slot="native-text-disclosure"] > details')!;
    const summary = detail.querySelector('summary')!;
    const full = within(detail.querySelector<HTMLElement>('div')!);
    const tail = full.getByText(/I came back the evening after I finished/);
    await expect(tail).not.toBeVisible();
    await userEvent.click(row.getByText(m.disclosure_show_more(), { exact: true }));
    await expect(detail).toHaveAttribute('open');
    await expect(summary).toHaveFocus();
    await expect(tail).toBeVisible();
    await expect(second!.querySelector('details[open]')).toBeNull();
    await userEvent.click(row.getByText(m.disclosure_show_less(), { exact: true }));
    await expect(detail).not.toHaveAttribute('open');
    await expect(tail).not.toBeVisible();
    const follow = `${m.library_follow()}: ${atlasShowcaseReviewer.displayName}`;
    const unfollow = `${m.library_follow_unfollow()}: ${atlasShowcaseReviewer.displayName}`;
    await userEvent.click(row.getByRole('button', { name: follow }));
    await userEvent.click(await row.findByRole('button', { name: unfollow }));
    await expect(await row.findByRole('button', { name: follow })).toBeVisible();
  },
};

export const CommunityReviewSearch: Story = {
  name: 'Interaction · search published reviews',
  tags: ['interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const title = bookReviewTitles[10]!;
    const reviewRegion = () => context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    const search = (region: HTMLElement, value: string) =>
      userEvent.type(
        within(region).getByRole('searchbox', { name: m.subject_book_review_search() }),
        value + '{Enter}',
      );
    await search(reviewRegion(), 'READING ALOUD');
    await atView(context, 'reviews');
    await expect(await canvas.findByRole('link', { name: title })).toBeVisible();
    await expect(reviewRegion().querySelectorAll('article')).toHaveLength(1);
    await expect(canvas.getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue('reading aloud');
    await userEvent.click(canvas.getByRole('link', { name: m.subject_book_review_search_clear() }));
    await expect(await canvas.findByRole('link', { name: bookReviewTitles[0]! })).toBeVisible();
    await userEvent.click(within(reviewRegion()).getByRole('link', { name: m.subject_community_more() }));
    await waitFor(() => expect(within(reviewRegion()).queryByRole('link', { name: bookReviewTitles[0]! })).toBeNull());
    await search(reviewRegion(), 'whose cloth went around a parcel');
    await expect(await canvas.findByRole('link', { name: bookReviewTitles[5]! })).toBeVisible();
    await expect(reviewRegion().querySelectorAll('article')).toHaveLength(1);
  },
};

export const CommunityReviewFilter: Story = {
  name: 'Interaction · filter by a published rating criterion',
  tags: ['interaction'],
  render: () => <BookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const controls = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="book-review-controls"]')!);
    await userEvent.click(await controls().findByText(m.search_filters(), { exact: true }));
    const criterion = controls().getByRole('link', { name: standardRatingQuestion.label });
    await expect(criterion).toHaveAttribute(
      'href',
      expect.stringContaining(`ratingQuestionId=${standardRatingQuestion.id}`),
    );
    await userEvent.click(criterion);
    await atView(context, 'reviews');
    const input = await controls().findByRole('searchbox', { name: m.subject_book_review_search() });
    await userEvent.type(input, 'ending room{Enter}');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.search_no_results())).toBeVisible();
    await userEvent.click(controls().getByText(m.search_filters(), { exact: true }));
    await userEvent.click(controls().getByRole('link', { name: m.subject_book_review_any_criterion() }));
    await expect(await canvas.findByRole('link', { name: bookReviewTitles[7]! })).toBeVisible();
    await expect(controls().getByRole('searchbox', { name: m.subject_book_review_search() })).toHaveValue(
      'ending room',
    );
  },
};

export const Editions: Story = {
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
export const Credits: Story = {
  render: () => <BookStory view="credits" />,
  play: (context) => atView(context, 'credits'),
};
export const Relations: Story = {
  render: () => <BookStory view="relations" />,
  play: (context) => atView(context, 'relations'),
};
export const Reviews: Story = {
  parameters: { __id: 'book-works-the-atlas-of-borrowed-days--reviews' },
  render: () => <BookStory view="reviews" />,
  play: (context) => atView(context, 'reviews'),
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
export const Lists: Story = { render: () => <BookStory view="lists" />, play: (context) => atView(context, 'lists') };
export const Details: Story = {
  render: () => <BookStory view="details" />,
  play: async (context) => {
    await atView(context, 'details');
    await expect(
      await within(context.canvasElement).findByText(bookStoryLabels.author!, { exact: true }),
    ).toBeVisible();
    await expect(
      await within(context.canvasElement).findByRole('link', { name: 'Lantern Quay bibliography' }),
    ).toBeVisible();
  },
};
async function openEditionWorkDetails(context: Context) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const edition = bookSummary(bookEditions[2]!.id, getLocale());
  await expect(await canvas.findByRole('heading', { level: 1, name: edition.label.value })).toBeVisible();
  const more = await canvas.findByText(m.subject_book_details_more(), { exact: true });
  const disclosure = more.closest('details')!;
  await expect(disclosure).not.toHaveAttribute('open');
  await userEvent.click(more);
  await expect(disclosure).toHaveAttribute('open');

  const details = within(disclosure);
  const workTitle = bookSummary(book.id, getLocale()).label.value;
  const workLink = await details.findByRole('link', { name: workTitle });
  await expect(workLink).toBeVisible();
  const address = new URL(linkHref(workLink), window.location.origin);
  await expect(address.pathname.split('/')[3]).toBe(book.id);
  await expect(address.searchParams.get('realm')).toBe(bookRealm);
  return { details, disclosure, workLink };
}

export const EditionReturn: Story = {
  name: 'Edition → same Book',
  render: () => <BookStory subject="edition" realm />,
  play: async (context) => {
    const { details, disclosure } = await openEditionWorkDetails(context);
    await userEvent.click(details.getByText(m.subject_book_details_fewer(), { exact: true }));
    await expect(disclosure).not.toHaveAttribute('open');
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
export const PermissionLimited: Story = {
  name: 'Member with limited contribution permission',
  render: () => <BookStory state="limited" />,
  play: bookReady,
};
export const MemberReadback: Story = {
  name: 'Member library and rating readback',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const state = await canvas.findByRole('combobox', { name: m.library_subject_entry() });
    await waitFor(() => expect(state).toBeEnabled());
    await expectSelectValue(state, recordedBookState(1)!);
    await expect(await canvas.findByRole('link', { name: bookRatingText(8.5, getLocale()) })).toBeVisible();
  },
};

export const PublicRatingRetry: Story = {
  name: 'Interaction · recover the public score alongside a saved rating',
  render: () => <BookStory state="rating-retry" />,
  tags: ['interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const saved = await canvas.findByRole('link', { name: bookRatingText(8.5, getLocale()) });
    const status = await canvas.findByRole('group', { name: m.rating_population_source_figure() });
    const retry = within(status).getByRole('button', { name: m.subject_section_retry() });
    await expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toBeNull();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(status.querySelector('[data-slot="work-rating-distribution"]')).toBeVisible();
      expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toHaveAttribute(
        'href',
        '#work-ratings',
      );
      expect(status).toHaveFocus();
    });
    await expect(saved).toHaveAttribute('href', '#book-ratings-and-reviews');
  },
};

export const TabNavigationInteraction: Story = {
  name: 'Interaction · all Book tabs and Back/Forward',
  render: () => <BookStory />,
  tags: ['interaction'],
  play: async (context) => {
    const frameUrl = window.location.href;
    await bookReady(context);
    // Visit the full route compositions, then return the main entry to its Overview.
    await expect(
      context.canvasElement.querySelector('[data-book-lead]')!.compareDocumentPosition(tabs(context.canvasElement)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    for (const view of supportedViews.slice(1)) {
      await visit(context, view);
      await expect(tabs(context.canvasElement).querySelector(`a[data-view="${view}"]`)).toHaveAttribute(
        'href',
        expect.stringContaining(book.id),
      );
    }
    await visit(context, 'overview');
    await historyTo(context, 'back', 'details');
    await historyTo(context, 'forward', 'overview');
    await expect(window.location.href).toBe(frameUrl);
  },
};
export const SignedOutNavigationInteraction: Story = {
  name: 'Interaction · signed-out reviews and return',
  render: () => <BookStory member={false} />,
  tags: ['interaction'],
  play: async (context) => {
    await bookReady(context);
    await expect(within(context.canvasElement).queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    await visit(context, 'reviews');
    const title = 'A city worth getting lost in';
    const search = () => within(context.canvasElement).getByRole('searchbox', { name: m.subject_book_review_search() });
    const review = () =>
      within(context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!).findByRole('link', {
        name: title,
      });
    await userEvent.type(search(), title.toUpperCase() + '{Enter}');
    await waitFor(() => expect(search()).toHaveValue(title.toLowerCase()));
    (await review()).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(context.canvasElement).findByRole('heading', { name: title, level: 1 })).toBeVisible();
    await historyTo(context, 'back', 'reviews');
    await expect(search()).toHaveValue(title.toLowerCase());
    await expect(await review()).toHaveFocus();
    await waitFor(async () => {
      const bounds = (await review()).getBoundingClientRect();
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    });
    await visit(context, 'overview');
  },
};
export const EditionsPaginationInteraction: Story = {
  name: 'Interaction · editions continuation and Back',
  render: () => <BookStory view="editions" />,
  tags: ['interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: bookEditions[2]!.labels.en! })).toBeVisible();
    const next = await canvas.findByRole('link', { name: m.subject_section_more({ label: m.subject_editions() }) });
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
  tags: ['interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    const next = await canvas.findByRole('link', { name: m.subject_section_more({ label: m.subject_editions() }) });
    const cursor = new URL(linkHref(next), window.location.origin).searchParams.get('cursor');
    await expect(cursor).toMatch(/^book-window-/);
    await userEvent.click(next);

    const editions = [bookEditions[12]!, bookEditions[13]!, staleComparisonEdition];
    await canvas.findByRole('link', { name: editions[0]!.labels.en! });
    const disclosure = context.canvasElement.querySelector<HTMLElement>('[data-slot="literary-edition-comparison"]')!;
    await userEvent.click(disclosure.querySelector('summary')!);
    const picker = within(disclosure);
    for (const edition of editions) {
      await userEvent.click(picker.getByRole('checkbox', { name: edition.labels.en! }));
    }
    await userEvent.click(picker.getByRole('button', { name: m.literary_reader_editions() }));
    const results = within(await picker.findByRole('region', { name: m.literary_reader_editions() }));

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
  },
};
export const NestedContentsReturnInteraction: Story = {
  name: 'Interaction · nested contents item and exact return',
  render: () => <BookStory view="contents" />,
  tags: ['interaction'],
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
    await historyTo(context, 'back', 'contents');
    await expect(await canvas.findByRole('link', { name: interludeLabel })).toBeVisible();
    await historyTo(context, 'back', 'overview');
    await historyTo(context, 'back', 'contents');
    await expect(await canvas.findByRole('link', { name: partLabel })).toBeVisible();
  },
};
export const ReviewReturnInteraction: Story = {
  name: 'Interaction · review continuation, reader and return',
  render: () => <BookStory view="reviews" />,
  tags: ['interaction'],
  play: async (context) => {
    await atView(context, 'reviews');
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.subject_community_more() }));
    const review = await canvas.findByRole('link', { name: 'Every borrowed day has a cost' });
    await userEvent.click(review);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Every borrowed day has a cost' })).toBeVisible();
    await historyTo(context, 'back', 'reviews');
    await visit(context, 'overview');
    await bookReady(context);
  },
};
export const EditionReturnInteraction: Story = {
  name: 'Interaction · edition → same Book → edition',
  render: () => <BookStory subject="edition" realm />,
  tags: ['interaction'],
  play: async (context) => {
    const frameUrl = window.location.href;
    const canvas = within(context.canvasElement);
    const workTitle = bookSummary(book.id, getLocale()).label.value;
    const editionTitle = bookSummary(bookEditions[2]!.id, getLocale()).label.value;
    const { details, workLink } = await openEditionWorkDetails(context);
    await expect(await details.findByText(new RegExp(`^${bookStoryLabels.translator!}$`, 'i'))).toBeVisible();
    await expect(await details.findByText(new RegExp(`^${bookStoryLabels.publisher!}$`, 'i'))).toBeVisible();
    await userEvent.click(workLink);
    await bookReady(context);
    await visit(context, 'editions');
    const edition = await canvas.findByRole('link', { name: editionTitle });
    await expect(edition).toHaveAttribute('target', '_blank');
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
  tags: ['interaction'],
  play: async (context) => {
    await atView(context, 'editions');
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.subject_section_retry() }));
    await expect(await canvas.findByRole('link', { name: bookEditions[0]!.labels.en! })).toBeVisible();
    await visit(context, 'reviews');
    await expect(await canvas.findByRole('link', { name: 'A city worth getting lost in' })).toBeVisible();
  },
};
export const PermissionLimitedInteraction: Story = {
  name: 'Interaction · denied rating and saved readback',
  render: () => <BookStory state="limited" />,
  tags: ['interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const rating = await canvas.findByRole('button', {
      name: m.subject_book_rate_stars({ stars: new Intl.NumberFormat(getLocale()).format(4) }),
    });
    rating.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.subject_rating_control_error())).toBeVisible();
    await visit(context, 'details');
    await visit(context, 'overview');
    await expect(await canvas.findByRole('link', { name: bookRatingText(8.5, getLocale()) })).toBeVisible();
  },
};
export const MemberReadbackInteraction: Story = {
  name: 'Interaction · library and rating writes read back',
  render: () => <BookStory />,
  tags: ['interaction'],
  play: async (context) => {
    await bookReady(context);
    const canvas = within(context.canvasElement);
    const state = await canvas.findByRole('combobox', { name: m.library_subject_entry() });
    await waitFor(() => expect(state).toBeEnabled());
    await chooseSelectValue(state, recordedBookState(2)!);
    await expectSelectValue(
      await canvas.findByRole('combobox', { name: m.library_subject_entry() }),
      recordedBookState(2)!,
    );
    const rating = await canvas.findByRole('button', {
      name: m.subject_book_rate_stars({ stars: new Intl.NumberFormat(getLocale()).format(4) }),
    });
    rating.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: bookRatingText(8, getLocale()) })).toBeVisible();
    await visit(context, 'details');
    await visit(context, 'overview');
    await expect(await canvas.findByRole('link', { name: bookRatingText(8, getLocale()) })).toBeVisible();
    await expectSelectValue(
      await canvas.findByRole('combobox', { name: m.library_subject_entry() }),
      recordedBookState(2)!,
    );
  },
};
