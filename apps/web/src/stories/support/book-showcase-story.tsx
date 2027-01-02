import { useStoryMember } from './visitor';
import { useCallback } from 'react';
import type { View } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookShelfState } from './book-shelf';
import {
  atlasEditions,
  book,
  bookEditions,
  bookId,
  editionFormats,
  editionPublisher,
  editionSpecs,
  bookRealm,
  bookSeries,
  bookSummary,
} from '../../kernel/fixtures/book-showcase';
import { selectBookListReview } from '../../kernel/fake/a-collection-review';
import type { ReviewItem } from '../../kernel/fixtures/collection-showcase';
import { prepareAtlasEditions } from '../../kernel/fake/book-catalogue-stress';
import { prepareFirstChapterSave } from '../../kernel/fake/library-checkpoint-story';
import { prepareReplyVisit } from './linked-replies';
import {
  bookDiscussionIds,
  bookStorySubject,
  editionDiscussionIds,
  prepareBookShowcase,
  type BookScenario,
} from '../../kernel/fake/book-showcase';
import accounts from '../../kernel/recorded/accounts.json';
import { openResourceDetails } from './resource-details';
import { chooseSelectOptionByName } from './select-option';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectViewHref } from '../../subject/subject-href';
import { prepareBookRatingDirectory } from './book-rating-directory';
import { PageStory, pageReady } from '../page';
import { atlasShowcaseReviewer } from '../../kernel/fake/book-review-fixtures';
import { SubjectReviewProfileStory } from './subject-review-profile-story';

type Context = { canvasElement: HTMLElement };

// Index the entire Work. Its native windows, reading material and membership evidence stay with the book fixture.
function editionCatalogue(): ReviewItem[] {
  return bookEditions.map((item, index) => {
    const [, language, published] = editionSpecs[index]!;
    const reading = atlasEditions.find(({ id }) => id === item.id);
    return {
      id: item.id,
      type: 'bf:Instance',
      labels: reading ? { en: book.label } : item.labels,
      description: reading?.description ?? item.descriptions.en ?? '',
      exampleOfWork: { id: book.id, labels: { en: book.label } },
      language,
      year: Number(published.slice(0, 4)),
      publisher: editionPublisher(index),
      format: editionFormats.find(({ id }) => id === editionSpecs[index]![5])!,
      cover: bookSummary(item.id).cover,
      color: '#193d47',
      ...(item.id === atlasEditions[1].id && { chapters: 120 }),
      ...(index === 2 && { characters: 687300, chapters: 16 }),
    };
  });
}

export function prepareBookVisit(state: BookScenario, member: boolean) {
  const release = prepareBookShowcase(state);
  if (
    state === 'edition-isbn' ||
    state === 'edition-find' ||
    state === 'edition-reading' ||
    state === 'edition-coverage'
  ) {
    if (state === 'edition-coverage') selectBookListReview({ catalogue: editionCatalogue(), searchOnly: true });
    const closeEditions = prepareAtlasEditions(state === 'edition-coverage');
    const dispose = prepareFirstChapterSave(...atlasEditions.map(({ id }) => id));
    return () => {
      dispose();
      closeEditions();
      if (state === 'edition-coverage') selectBookListReview(undefined, false);
      release();
    };
  }
  if (!member || state !== 'rich') return release;
  const { id, handle, displayName } = accounts.accounts[0]!;
  const releaseReplies = prepareReplyVisit({ id, handle, displayName, avatar: null }, [
    ...bookDiscussionIds,
    ...editionDiscussionIds,
  ]);
  return () => {
    releaseReplies();
    release();
  };
}

export function BookStory({
  state = 'rich',
  view = 'overview',
  member: fixedMember,
  subject = 'book',
  realm = false,
  reviewQuery,
  ratingQuestionId,
  relatedCursor,
  fragment = '',
}: {
  state?: BookScenario;
  view?: View;
  member?: boolean;
  subject?: 'book' | 'edition' | 'serial' | 'series';
  realm?: boolean;
  reviewQuery?: string;
  ratingQuestionId?: string;
  relatedCursor?: string;
  fragment?: string;
}) {
  const locale = getLocale();
  const member = useStoryMember(fixedMember);
  const prepareFixture = useCallback(() => {
    const release = prepareBookVisit(state, member && !realm);
    if (subject !== 'book' || !['rich', 'rating-directory', 'rating-directory-sparse', 'narration', 'narration-uncertain'].includes(state))
      return release;
    const directory = prepareBookRatingDirectory(state);
    return () => { directory(); release(); };
  }, [state, member, realm, subject]);
  const id =
    subject === 'serial'
      ? atlasEditions[0].id
      : subject === 'edition'
        ? bookEditions[2]!.id
        : subject === 'series'
          ? bookSeries.id
          : bookStorySubject(state).id;
  const localized = { id, label: bookSummary(id, locale).label.value };
  const search = new URLSearchParams();
  if (realm) search.set('realm', bookRealm);
  if (view === 'relations' && relatedCursor) {
    search.set('node', 'related-works');
    search.set('cursor', relatedCursor);
  }
  if (view === 'reviews' && reviewQuery) search.set('q', reviewQuery);
  if (view === 'reviews' && ratingQuestionId) search.set('ratingQuestionId', ratingQuestionId);
  const page = (
    <PageStory
      previewNewTabs
      prepareFixture={prepareFixture}
      visitor={member ? 'Signed In' : 'Signed Out'}
      accountId={member ? accounts.accounts[0]!.id : undefined}
      credentialMode={member ? 'session' : 'anonymous'}
      path={`${subjectViewHref(localized, locale, view)}${search.size ? `?${search}` : ''}${fragment}`}
      audienceFixture={state === 'rich' && !realm ? 'book' : undefined}
      ratingsFixture={
        state === 'sparse' || state === 'short'
          ? 'subject-ratings-empty'
          : state === 'summary-only'
            ? 'subject-ratings-below-threshold'
            : 'book-showcase-ratings'
      }
    />
  );
  return member && state === 'rich' && subject === 'book' && !realm ? (
    <SubjectReviewProfileStory
      threadId={bookId(1000)}
      reviewer={atlasShowcaseReviewer}
      reviewCount={494}
      followerCount={2002}
    >
      {page}
    </SubjectReviewProfileStory>
  ) : (
    page
  );
}

export function tabs(element: HTMLElement) {
  return element.querySelector<HTMLElement>('[data-slot="view-tabs"]')!;
}
export async function atView(context: Context, view: View | 'classification') {
  await pageReady(context);
  await waitFor(() => {
    if (view === 'contents') {
      const formats = context.canvasElement.querySelector('[data-slot="book-contents-formats"]');
      if (formats) expect(formats).not.toHaveAttribute('aria-busy', 'true');
    }
    const frame = context.canvasElement.querySelector('[data-slot="subject-frame"]');
    if (frame) return expect(frame).toHaveAttribute('data-view-page', view);
    const bar = tabs(context.canvasElement);
    expect(bar.querySelector('[role="tab"][aria-selected="true"], [aria-current="page"]')).toHaveAttribute(
      'data-view',
      view,
    );
    if (bar.querySelector('[role="tab"]') && view !== 'overview') {
      expect(
        context.canvasElement.querySelector(
          view === 'classification'
            ? '[data-slot="subject-concept-tags"]'
            : view === 'relations'
              ? '[data-slot="book-related-works"][id^="detail-relations-"], [data-slot="relation-stream"]'
              : '[data-slot="book-contents-formats"], [data-slot="hosted-subject-contents"]',
        ),
      ).toBeVisible();
    }
  });
}
export async function bookReady(context: Context) {
  await atView(context, 'overview');
  const title = bookSummary(book.id, getLocale()).label.value;
  await expect(await within(context.canvasElement).findByRole('heading', { level: 1, name: title })).toBeVisible();
  await waitFor(() =>
    expect(context.canvasElement.querySelector('[data-slot="subject-summary"]')).toHaveTextContent(
      'In a harbour city where the tide returns lost objects',
    ),
  );
  await waitFor(() => {
    const image = Array.from(
      context.canvasElement.querySelectorAll<HTMLImageElement>('[data-slot="subject-header"] img'),
    ).find((candidate) => {
      const bounds = candidate.getBoundingClientRect();
      const style = window.getComputedStyle(candidate);
      return bounds.width > 0 && bounds.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
    });
    expect(image).toBeDefined();
    expect(image?.naturalWidth).toBeGreaterThan(0);
    expect(image?.currentSrc).toContain(`/media/${bookSummary(book.id, getLocale()).cover?.media}/webp-`);
  });
  const menu = context.canvasElement.querySelector<HTMLElement>('[data-slot="book-more-actions"]')!;
  await expect(menu.querySelector('[data-slot="content-action-trigger"]')).toBeVisible();
  await expect(menu.querySelector('[data-slot="subject-facts"]')).toBeNull();
  await expect(context.canvasElement.querySelector('[data-slot="literary-overview-destinations"]')).toBeNull();
  await expect(context.canvasElement).not.toHaveTextContent(/unlabelled/i);
}

export async function openBookDetails({ canvasElement }: Context) {
  const menu = canvasElement.querySelector<HTMLElement>('[data-slot="book-more-actions"]')!;
  await openResourceDetails(menu, m.subject_details());
  return within(canvasElement.ownerDocument.body).getByRole('dialog', { name: m.subject_details() });
}

export async function openReadingStatus(context: Context) {
  const canvas = within(context.canvasElement);
  const state = await bookShelfState(context);
  const name = m.library_entry_management_reading();
  await chooseSelectOptionByName(state, name);
  await expect(await canvas.findByRole('heading', { level: 1, name }, { timeout: 8_000 })).toBeVisible();
}

export async function visit(context: Context, view: View | 'classification') {
  const link =
    view === 'overview' && context.canvasElement.querySelector('[data-slot="subject-frame"]')
      ? context.canvasElement.querySelector<HTMLElement>('#subject-heading a')!
      : tabs(context.canvasElement).querySelector<HTMLElement>(`[data-view="${view}"]`)!;
  const overflow = link.closest('details');
  if (overflow && !overflow.open) await userEvent.click(overflow.querySelector('summary')!);
  await userEvent.click(link);
  await atView(context, view);
}
export async function historyTo(context: Context, direction: 'back' | 'forward', view: View) {
  window.history[direction]();
  await atView(context, view);
}
