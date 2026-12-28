import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookRatingText } from '../../../features/pages/book-rating-stars';
import { communityRegionAnchor, subjectPublicationHref } from '../../../features/pages/subject-community-navigation';
import { reviewMembership } from '../../support/review-membership';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import memberships from '../../../kernel/recorded/my-realms.json';
import { chamberRealm, prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicBook, classicSummary } from '../../../kernel/fixtures/classic-books';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { NewThreadComposition } from '../../../threads/new-thread-composition';
import { PageStory } from '../../page';
import { ClassicBookStory, classicBookReady, frontPageClassic } from '../../support/classic-book-story';

const meta = {
  title: 'Book/Works/Review Composer',
  component: NewThreadComposition,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    docs: {
      description: {
        component:
          'Write for the work selected in ReviewSection. The publication route checks the destination and mounts NewThreadComposition. Rate the book, then decide whether the saved score belongs in the review.',
      },
    },
  },
} satisfies Meta<typeof NewThreadComposition>;
export default meta;
type Story = StoryObj;

const work = classicBook(frontPageClassic);

function reviewVisit() {
  const locale = getLocale();
  const subject = { id: work.id, label: classicSummary(work.id, locale).label.value };
  const returnTo = `${subjectViewHref(subject, locale, 'overview')}#${communityRegionAnchor('reviews')}`;
  const path = subjectPublicationHref({
    locale,
    subjectId: work.id,
    placeId: PAGE_GLOBAL_CONTEXT,
    kind: 'review',
    returnTo,
  });
  return { path, returnTo };
}

async function composerReady({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(canvasElement);
  const heading = await view.findByRole('heading', { level: 1, name: m.thread_review_write() });
  await expect(heading).toBeVisible();
  const article = heading.closest('article')!;
  const writer = within(article);
  await expect(await writer.findByRole('textbox', { name: m.thread_title_label() })).toBeEnabled();
  await expect(await writer.findByRole('textbox', { name: m.thread_review_body() })).toBeVisible();
  await expect(await writer.findByRole('button', { name: m.thread_review_publish() })).toBeDisabled();
  const back = writer.getByRole('link', {
    name: classicSummary(work.id, getLocale()).label.value,
  }) as HTMLAnchorElement;
  await expect(back).toHaveAttribute('href', reviewVisit().returnTo);
  return back;
}

export const WriteAReview: Story = {
  name: 'Write a Review',
  beforeEach: () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin === storyKernelOrigin && url.pathname === '/v1/me/realms') {
        return Response.json({
          items: [reviewMembership(chamberRealm.id, chamberRealm.title), ...memberships.items],
          next: null,
        });
      }
      if (
        url.pathname !== '/api/search/suggestions' ||
        url.searchParams.get('filter') !== JSON.stringify({ type: { in: ['skos:Concept'] } })
      )
        return original(input, init);
      const query = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
      const labels = { en: 'Illustrations', 'zh-Hant': '插圖', 'zh-Hans': '插图', ja: '挿絵' };
      return Response.json({
        types: { 'skos:Concept': { en: 'Concept', 'zh-Hant': '概念' } },
        subjects: Object.values(labels).some((label) => label.toLowerCase().includes(query))
          ? [
              {
                id: '0193b000-0000-7000-8000-000000080002',
                type: 'skos:Concept',
                labels,
                aliases: {},
                descriptions: {},
                summary: null,
                facts: {},
              },
            ]
          : [],
      });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareFixture={prepareClassicBookFixture}
      ratingsFixture="subject-ratings-global"
      path={reviewVisit().path}
    />
  ),
  play: async (context) => {
    await composerReady(context);
  },
};

function prepareDestinationPages(empty: boolean) {
  const original = globalThis.fetch;
  let retry = false;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/me/realms') return original(input, init);
    if (empty) return Response.json({ items: [], next: null });
    if (!retry) {
      retry = true;
      return Response.json({ code: 'unavailable' }, { status: 503 });
    }
    const cursor = url.searchParams.get('cursor');
    if (!cursor) return Response.json({ items: [], next: 'reading-circles' });
    if (cursor === 'reading-circles')
      return Response.json({
        items: [
          reviewMembership(memberships.items[0]!.realmId, chamberRealm.title),
          reviewMembership(chamberRealm.id, chamberRealm.title),
        ],
        next: 'end',
      });
    return Response.json({ items: [], next: null });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

export const NoMemberships: Story = {
  ...WriteAReview,
  beforeEach: () => prepareDestinationPages(true),
};

export const MatchingNames: Story = {
  ...WriteAReview,
  beforeEach: () => prepareDestinationPages(false),
};

async function ratedDraft(context: { canvasElement: HTMLElement }) {
  const back = await composerReady(context);
  const writer = within(back.closest('article')!);
  const title = writer.getByRole('textbox', { name: m.thread_title_label() });
  await userEvent.type(title, 'The last chapter');
  const body = await waitFor(() => {
    const editor = writer.getByRole('textbox', { name: m.thread_review_body() });
    expect(editor).toHaveClass('ProseMirror');
    return editor;
  });
  body.focus();
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', 'A quiet ending.');
  body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  await waitFor(() => expect(body).toHaveTextContent('A quiet ending.'));
  const trigger = await writer.findByRole('button', { name: m.work_rating_rate() });
  const page = within(context.canvasElement.ownerDocument.body);
  const save = async (score: number) => {
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(await page.findByRole('dialog', { name: m.subject_rating_control_label() }));
    await expect(dialog.getByRole('combobox', { name: m.rating_visibility() })).toHaveTextContent(
      m.library_visibility_private(),
    );
    await userEvent.click(dialog.getByRole('button', { name: new Intl.NumberFormat(getLocale()).format(score) }));
    await userEvent.click(dialog.getByRole('button', { name: m.subject_rating_control_save() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent(bookRatingText(score, getLocale()));
    const cite = await writer.findByRole('checkbox', {
      name: m.review_rating_include(),
    });
    await expect(cite).not.toBeChecked();
    await expect(cite).toHaveAccessibleDescription(
      `${bookRatingText(score, getLocale())} ${m.thread_review_details_citation_help()}`,
    );
    const pageWidth = context.canvasElement.ownerDocument.documentElement;
    await expect(pageWidth.scrollWidth).toBeLessThanOrEqual(pageWidth.clientWidth + 1);
    return cite;
  };
  const first = await save(8.5);
  await userEvent.tab();
  await expect(first).toHaveFocus();
  await userEvent.keyboard(' ');
  await expect(first).toBeChecked();
  return { save, writer, title, body };
}

export const ChangeDestination: Story = {
  ...WriteAReview,
  name: 'Change where a review appears',
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.subject_book_review_write() }));
    const { writer, title, body } = await ratedDraft(context);
    const change = writer.getByRole('button', { name: m.thread_review_change_place() });
    await userEvent.click(change);
    await userEvent.click(await writer.findByRole('button', { name: memberships.items[0]!.name }));
    await expect(await writer.findByText(m.thread_review_blocked())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(change).toHaveFocus();
    await expect(title).toHaveValue('The last chapter');
    await expect(body).toHaveTextContent('A quiet ending.');
    await userEvent.click(change);
    await userEvent.click(await writer.findByRole('button', { name: chamberRealm.title }));
    await expect(await writer.findByRole('button', { name: m.thread_review_copy_continue() })).toBeEnabled();
    await expect(writer.getByRole('button', { name: m.thread_review_publish() })).toBeDisabled();
    await expect(writer.getByRole('checkbox', { name: m.review_rating_include() })).toBeChecked();
  },
};

export const RateWhileWriting: Story = {
  ...WriteAReview,
  name: 'Interaction · change a private rating without disclosing it or losing the review',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { save, writer, title, body } = await ratedDraft(context);
    await save(0);
    await expect(await writer.findByText(m.review_rating_changed())).toBeVisible();
    await expect(title).toHaveValue('The last chapter');
    await expect(body).toHaveTextContent('A quiet ending.');
    await expect(writer.getByRole('button', { name: m.thread_review_publish() })).toBeEnabled();
  },
};

export const ReturnToBookReviews: Story = {
  name: 'Interaction · open the editor and return to the book’s reviews',
  tags: ['!dev', 'interaction'],
  render: () => <ClassicBookStory />,
  play: async (context) => {
    await classicBookReady()(context);
    const canvas = within(context.canvasElement);
    const write = await canvas.findByRole('link', { name: m.subject_book_review_write() });
    const reviews = context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    const returnAnchor = reviews.id;
    await userEvent.click(write);
    const back = await composerReady(context);
    await expect(reviews).not.toBeInTheDocument();
    await expect(back.hash).toBe(`#${returnAnchor}`);
    await userEvent.click(back);
    await classicBookReady()(context);
    const restored = context.canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!;
    await expect(restored).toHaveAttribute('id', returnAnchor);
    await expect(within(restored).getByRole('heading', { name: m.subject_book_community_reviews() })).toHaveFocus();
    await expect(back).not.toBeInTheDocument();
  },
};
