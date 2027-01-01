import { visitedPageName } from '../../support/visited-page-name';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookRatingText } from '../../../features/pages/book-rating-stars';
import { communityRegionAnchor, subjectPublicationHref } from '../../../features/pages/subject-community-navigation';
import { reviewMembership } from '../../support/review-membership';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareReadingSignals } from '../../../kernel/fake/reading-signals';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import memberships from '../../../kernel/recorded/my-realms.json';
import publicClub from '../../../kernel/recorded/realm.json';
import {
  chamberRealm,
  chamberReviewId,
  prepareChamberReview,
  prepareClassicBookFixture,
  publishEarlierChamberReview,
} from '../../../kernel/fake/classic-books';
import { classicBook, classicFixtureId, classicSummary } from '../../../kernel/fixtures/classic-books';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { NewThreadComposition } from '../../../threads/new-thread-composition';
import { threadLocation } from '../../../threads/thread-href';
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
          'Write a Review starts with a private 9.5/10 for Dream of the Red Chamber. Choose Illustrations under Review themes. Decide whether the review should show your score. Publish to Global, edit the opening and return to Reviews through the book link. Unsent writing resumes in this browser for the same account and destination.',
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
  const title = await writer.findByRole('textbox', { name: m.thread_title_label() });
  const body = await writer.findByRole('textbox', { name: m.thread_review_body() });
  await expect(title).toBeEnabled();
  await expect(body).toBeVisible();
  if (title instanceof HTMLInputElement && !title.value)
    await expect(await writer.findByRole('button', { name: m.thread_review_publish() })).toBeDisabled();
  await expect(writer.queryByText(m.thread_draft_heading())).toBeNull();
  const strip = article.querySelector<HTMLElement>('[data-slot="editor-tool-strip"]');
  await expect(strip).toBeVisible();
  await expect(strip!.scrollWidth).toBeLessThanOrEqual(strip!.clientWidth + 1);
  const back = writer.getByRole('link', {
    name: work.title[getLocale()] ?? work.title.en!,
  }) as HTMLAnchorElement;
  await expect(back).toHaveAttribute('href', reviewVisit().returnTo);
  return back;
}

function withFeedback(prepare: typeof prepareClassicBookFixture) {
  return () => {
    const requests = prepareStoryServerRequests();
    const release = prepare();
    const feedback = prepareReadingSignals(work.id, 'empty');
    return () => {
      feedback();
      release();
      requests();
    };
  };
}
const prepareRatedReview = withFeedback(prepareChamberReview);
const prepareUnratedReview = withFeedback(prepareClassicBookFixture);

function BookReview({ unrated = false }: { unrated?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareFixture={unrated ? prepareUnratedReview : prepareRatedReview}
      ratingsFixture="subject-ratings-global"
      path={reviewVisit().path}
    />
  );
}

async function expectPrivateScoreExcluded(canvas: HTMLElement, score: number) {
  const actions = canvas.querySelector('[data-slot="publication-actions"]');
  await expect(actions).toHaveTextContent(m.review_rating_excluded());
  await expect(actions).not.toHaveTextContent(new Intl.NumberFormat(getLocale()).format(score));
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
      return original(input, init);
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  },
  render: () => <BookReview />,
  play: async (context) => {
    await composerReady(context);
    const writer = within(context.canvasElement);
    await expect(await writer.findByRole('checkbox', { name: m.review_rating_include() })).not.toBeChecked();
    await expectPrivateScoreExcluded(context.canvasElement, 9.5);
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

function existingReviewPath() {
  return threadLocation(
    getLocale(),
    { id: chamberReviewId },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    reviewVisit().returnTo,
  );
}

function existingReviewTab(url: URL) {
  if (url.pathname + url.search !== existingReviewPath()) return;
  const tab = new URL('iframe.html', window.location.href);
  tab.searchParams.set('viewMode', 'story');
  tab.searchParams.set('id', 'book-works-review-composer--published-review');
  tab.searchParams.set('globals', 'locale:' + getLocale());
  return tab;
}

function prepareExistingReview() {
  const release = prepareClassicBookFixture();
  publishEarlierChamberReview();
  return release;
}

export const PublishedReview: Story = {
  name: 'Published review',
  play: async ({ canvas }) => {
    await canvas.findByText('The garden feels different after the first snowfall.', {}, { timeout: 10_000 });
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareFixture={prepareExistingReview}
      ratingsFixture="subject-ratings-global"
      path={existingReviewPath()}
    />
  ),
};

export const ExistingReviewConflict: Story = {
  name: 'Another tab published first',
  parameters: {
    docs: {
      description: {
        story:
          'This draft was refused because another tab published a review first. Open that review in a new tab or dismiss the notice and keep writing.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareFixture={prepareClassicBookFixture}
      ratingsFixture="subject-ratings-global"
      previewNewTabs={existingReviewTab}
      path={reviewVisit().path}
    />
  ),
  play: async (context) => {
    const { writer, title, body } = await ratedDraft(context);
    publishEarlierChamberReview();
    const publish = writer.getByRole('button', { name: m.thread_review_publish() });
    await waitFor(() => expect(publish).toBeEnabled());
    await userEvent.click(publish);
    const existing = await writer.findByRole('link', { name: m.thread_review_existing() });
    await expect(existing).toHaveAttribute('href', existingReviewPath());
    await expect(existing).toHaveAttribute('target', '_blank');
    await expect(title).toHaveValue('The last chapter');
    await expect(body).toHaveTextContent('A quiet ending.');
  },
};

export const NoMemberships: Story = {
  ...WriteAReview,
  beforeEach: () => prepareDestinationPages(true),
};

export const MatchingNames: Story = {
  ...WriteAReview,
  beforeEach: () => prepareDestinationPages(false),
};

const circleAddress = 'red-chamber-readers';

function prepareJoinedDestinations() {
  const original = globalThis.fetch;
  const circle = {
    ...publicClub.realm,
    realmId: chamberRealm.id,
    title: chamberRealm.title,
    address: circleAddress,
    headRevisionId: classicFixtureId(work.id, 7700),
  };
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return original(input, init);
    if (url.pathname === '/v1/me/realms') {
      // The joined destination occurs only in the final window. Construct only the requested page.
      const page = Number(url.searchParams.get('cursor') ?? 1);
      if (page === 1) return Response.json({ items: memberships.items, next: '2' });
      if (page === 2) return Response.json({ items: [], next: '3' });
      if (page === 500) return Response.json({ items: [reviewMembership(circle.realmId, circle.title)], next: null });
      return Response.json({
        items: [reviewMembership(classicFixtureId(work.id, 8000 + page), `Poetry circle ${page}`)],
        next: String(page + 1),
      });
    }
    for (const realm of [publicClub.realm, circle]) {
      if (url.pathname === `/v1/realmAddresses/${realm.address}`) return Response.json({ realmId: realm.realmId });
      const path = `/v1/realms/${realm.realmId}`;
      if (url.pathname === path) return Response.json({ realm });
      if (url.pathname === path + '/members/me') {
        const member = realm === circle;
        return Response.json({ state: member ? 'member' : 'none', since: member ? circle.createdAt : null });
      }
      if (url.pathname === path + '/participation') return new Response(null, { status: 204 });
    }
    return original(input, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

async function openJoinedDestinations(context: { canvasElement: HTMLElement }) {
  const back = await composerReady(context);
  const writer = within(back.closest('article')!);
  const title = writer.getByRole('textbox', { name: m.thread_title_label() });
  await userEvent.type(title, 'The garden in winter');
  const change = writer.getByRole('button', { name: m.thread_review_change_place() });
  await userEvent.click(change);
  const overlay = within(context.canvasElement.ownerDocument.body);
  const picker = within(await overlay.findByRole('region', { name: m.thread_review_choose_realm() }));
  await picker.findByRole('button', { name: memberships.items[0]!.name });
  return { writer, picker, title, change, overlay };
}

export const KnownJoinedRealm: Story = {
  beforeEach: prepareJoinedDestinations,
  render: () => <BookReview />,
  play: async (context) => {
    const { writer, picker, title, change, overlay } = await openJoinedDestinations(context);
    const input = picker.getByRole('textbox', { name: m.realm_picker_input() });
    await userEvent.click(input);
    await userEvent.paste(publicClub.realm.realmId);
    await userEvent.keyboard('{Enter}');
    await expect(await picker.findByText(m.my_realms_standing_none())).toBeVisible();
    await expect(picker.queryByRole('button', { name: m.home_realm_select() })).toBeNull();
    await userEvent.clear(input);
    await userEvent.paste(`${window.location.origin}/${getLocale()}/realms/by-address/${circleAddress}`);
    await userEvent.keyboard('{Enter}');
    const choose = await picker.findByRole('button', { name: m.home_realm_select() });
    await expect(choose).toHaveAccessibleDescription(expect.stringContaining(chamberRealm.title));
    await userEvent.click(choose);
    await expect(await overlay.findByRole('button', { name: m.thread_review_copy_continue() })).toBeEnabled();
    await userEvent.click(overlay.getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(change).toHaveFocus());
    await expect(title).toHaveValue('The garden in winter');
    const publish = writer.getByRole('button', { name: m.thread_review_publish() });
    await userEvent.click(change);
    const reopened = await overlay.findByRole('textbox', { name: m.realm_picker_input() });
    await userEvent.type(reopened, `r/${circleAddress}{Enter}`);
    await expect(await overlay.findByRole('button', { name: m.home_realm_select() })).toBeEnabled();
    await expect(publish).toBeDisabled();
  },
};

export const PreviousRealmPage: Story = {
  beforeEach: prepareJoinedDestinations,
  render: () => <BookReview />,
  play: async (context) => {
    const { picker, title } = await openJoinedDestinations(context);
    const more = () => picker.findByRole('button', { name: visitedPageName('next') });
    await userEvent.click(await more());
    await picker.findByText(m.public_account_realms_more());
    await expect(picker.getByRole('button', { name: visitedPageName('first') })).toBeEnabled();
    await userEvent.click(await more());
    await picker.findByRole('button', { name: 'Poetry circle 3' });
    await userEvent.click(picker.getByRole('button', { name: visitedPageName('previous') }));
    await picker.findByText(m.public_account_realms_more());
    await userEvent.click(await more());
    await picker.findByRole('button', { name: 'Poetry circle 3' });
    const input = picker.getByRole('textbox', { name: m.realm_picker_input() });
    await userEvent.type(input, `${chamberRealm.id}{Enter}`);
    await picker.findByRole('button', { name: m.home_realm_select() });
    await userEvent.click(picker.getByRole('button', { name: m.header_search_clear() }));
    await expect(input).toHaveFocus();
    await expect(picker.getByRole('button', { name: 'Poetry circle 3' })).toBeEnabled();
    await expect(title).toHaveValue('The garden in winter');
  },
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
  const save = async (score: 8.5 | 0) => {
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(await page.findByRole('dialog', { name: m.subject_rating_control_label() }));
    await expect(dialog.getByRole('combobox', { name: m.rating_visibility() })).toHaveTextContent(
      m.library_visibility_private(),
    );
    const slider = dialog.getByRole('slider');
    slider.focus();
    await userEvent.keyboard(score === 0 ? '{Home}' : '{End}{ArrowLeft>3/}');
    await expect(slider).toHaveAttribute('aria-valuenow', String(score * 2));
    await userEvent.click(dialog.getByRole('button', { name: m.subject_rating_control_save() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent(bookRatingText(score, getLocale()));
    const cite = await writer.findByRole('checkbox', {
      name: m.review_rating_include(),
    });
    await expect(cite).not.toBeChecked();
    await expectPrivateScoreExcluded(context.canvasElement, score);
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
  const actions = context.canvasElement.querySelector('[data-slot="publication-actions"]');
  await expect(actions).toHaveTextContent(m.review_rating_shown());
  await expect(actions).toHaveTextContent(new Intl.NumberFormat(getLocale()).format(8.5));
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
    const overlay = within(context.canvasElement.ownerDocument.body);
    const publish = writer.getByRole('button', { name: m.thread_review_publish() });
    const includeRating = writer.getByRole('checkbox', { name: m.review_rating_include() });
    const change = writer.getByRole('button', { name: m.thread_review_change_place() });
    await userEvent.click(change);
    await userEvent.click(await overlay.findByRole('button', { name: memberships.items[0]!.name }));
    await expect(await overlay.findByText(m.thread_review_blocked())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(change).toHaveFocus());
    await expect(title).toHaveValue('The last chapter');
    await expect(body).toHaveTextContent('A quiet ending.');
    await userEvent.click(change);
    await userEvent.click(await overlay.findByRole('button', { name: chamberRealm.title }));
    await expect(await overlay.findByRole('button', { name: m.thread_review_copy_continue() })).toBeEnabled();
    await expect(publish).toBeDisabled();
    await expect(includeRating).toBeChecked();
  },
};

export const RateWhileWriting: Story = {
  ...WriteAReview,
  render: () => <BookReview unrated />,
  name: 'Interaction · change a private rating without disclosing it or losing the review',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    const { save, writer, title, body } = await ratedDraft(context);
    await save(0);
    await expect(await writer.findByText(m.review_rating_changed())).toBeVisible();
    await expectPrivateScoreExcluded(context.canvasElement, 8.5);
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
