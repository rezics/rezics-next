import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RatingQuestion } from '../src/ratings/question-contract';
import { renderedDocument } from './support/rendered-document';
import type { CommunityEntry, SubjectCommunity } from '../src/features/pages/subject-community';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { BookRatingProvider, BookPersonalRating } = await import('../src/features/pages/book-ratings-authoring');
const { ReadingDomainContext } = await import('../src/features/pages/reading-overview');
const { isStarRating } = await import('../src/features/pages/book-rating-stars');
const { RatingControlView } = await import('../src/features/pages/rating-control');
const { GLOBAL, QUESTION } = await import('../src/features/pages/subject-ratings');
const { RatingsContext } = await import('../src/features/pages/subject-ratings-view');
const { RatingControlContext } = await import('../src/features/pages/rating-control-context');
const { ReviewSection } = await import('../src/features/pages/review-section');
const { SubjectCommunityContext } = await import('../src/features/pages/subject-community-view');

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const boardId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const reader = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';
const returnTo = `/en/subjects/${subjectId}/the-atlas-of-borrowed-days`;
const question: RatingQuestion = {
  id: QUESTION,
  revision: 1,
  label: 'Your rating',
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
};

function renderAuthoring(
  session: 'signed-in' | 'signed-out',
  entry?: CommunityEntry,
  placeId = GLOBAL,
  communityReader = session === 'signed-in' ? reader : null,
  subjectType = 'schema:Book',
) {
  const query = new QueryClient();
  const community: SubjectCommunity = {
    now: '2026-11-29T12:00:00Z',
    reader: communityReader,
    authors: {},
    regions: {
      review: {
        state: 'ready',
        threads: [],
        next: null,
        reactionsAsOf: null,
        context: {
          subjectId,
          subjectLabel: 'The Atlas of Borrowed Days',
          place:
            placeId === GLOBAL
              ? { kind: 'global', id: GLOBAL }
              : { kind: 'realm', id: placeId, title: 'Reading Realm' },
        },
        request: {
          kind: 'subjectThreads',
          id: subjectId,
          place: placeId,
          threadKind: 'review',
          limit: 10,
        },
        ...(entry ? { entry } : {}),
      },
    },
  };
  try {
    return renderToStaticMarkup(
      <QueryClientProvider client={query}>
        <RatingControlContext.Provider
          value={{
            locale: 'en',
            subjectId,
            returnTo,
            session,
            own: session === 'signed-in' ? { reader, kind: 'ready', units: null } : undefined,
            ...(session === 'signed-in' && {
              binding: {
                key: reader,
                reader,
                subjectId,
                locale: 'en',
                view: 'overview',
                scope: { reader, admission: 1, view: 'overview', cacheEpoch: 0 },
                isCurrent: () => true,
                retire: () => {},
                beginRatingWrite: () => null,
              },
            }),
          }}
        >
          <RatingsContext.Provider
            value={{
              question: { kind: 'ready', value: question },
              figure: { kind: 'absent' },
              global: { kind: 'absent' },
              statistics: { kind: 'ready', value: [] },
            }}
          >
            <SubjectCommunityContext.Provider value={community}>
              <BookRatingProvider subjectId={subjectId} subjectType={subjectType} locale="en">
                <ReadingDomainContext value="book">
                  <BookPersonalRating />
                  <ReviewSection
                    id="reviews"
                    subject={{ id: subjectId, label: 'The Atlas of Borrowed Days' }}
                    locale="en"
                    placement="overview"
                    region={community.regions.review!}
                    href={returnTo + '/reviews'}
                    currentHref={returnTo}
                    authors={community.authors}
                    now={community.now}
                  />
                </ReadingDomainContext>
              </BookRatingProvider>
            </SubjectCommunityContext.Provider>
          </RatingsContext.Provider>
        </RatingControlContext.Provider>
      </QueryClientProvider>,
    );
  } finally {
    query.clear();
  }
}

test('an absent vote in the book layout opens a work editor only on an actual Book', () => {
  const entry = { state: 'current', policy: { title: 'Reviews', revision: '1' }, action: 'allowed' } as const;
  for (const type of ['schema:Book', 'schema:BookSeries', 'schema:ComicSeries', 'schema:PublicationVolume']) {
    const document = renderedDocument(renderAuthoring('signed-in', entry, GLOBAL, reader, type));
    const triggers = document.querySelectorAll('[data-slot=personal-rating-trigger]');
    expect(triggers).toHaveLength(type === 'schema:Book' ? 1 : 0);
    expect(document.querySelector('[data-slot=book-write-review]')).not.toBeNull();
  }
});

test('guests can sign in to rate or review the displayed Book', () => {
  const html = renderAuthoring('signed-out', {
    state: 'current',
    policy: { title: 'Reviews', revision: '1' },
    action: 'sign-in',
  });
  const document = renderedDocument(html);
  const links = Array.from(document.querySelectorAll('a[href^="/auth/sign-in?"]'));
  expect(links).toHaveLength(2);
  const ratings = links.filter((link) => link.textContent === 'Rate this book');
  expect(ratings).toHaveLength(1);
  for (const rating of ratings) {
    expect(rating.getAttribute('href')).toContain(encodeURIComponent(returnTo));
  }
  const section = document.querySelector('#book-ratings-and-reviews')!;
  expect(section.querySelector('h2')?.textContent).toBe('Ratings & Reviews');
  expect(section.querySelectorAll('button, a')).toHaveLength(1);
  const link = section.querySelector('[data-slot=book-write-review]')!;
  expect(link.textContent).toBe('Write a Review');
  const signIn = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
  expect(signIn.pathname).toBe('/auth/sign-in');
  const composer = new URL(signIn.searchParams.get('return_to')!, signIn);
  expect(composer.pathname).toBe(`/en/subjects/${subjectId}/publish/${GLOBAL}/review`);
  expect(composer.searchParams.get('returnTo')).toBe(`${returnTo}#subject-community-reviews`);
});

test('a signed-in reader opens the review composer directly from a public Global Book page', () => {
  const entry = { state: 'current', policy: { title: 'Reviews', revision: '1' }, action: 'sign-in' } as const;
  const document = renderedDocument(renderAuthoring('signed-in', entry, GLOBAL, null));
  const link = document.querySelector('#book-ratings-and-reviews [data-slot=book-write-review]')!;
  const composer = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
  expect(composer.pathname).toBe(`/en/subjects/${subjectId}/publish/${GLOBAL}/review`);
  expect(composer.searchParams.get('returnTo')).toBe(`${returnTo}#subject-community-reviews`);
  expect(renderAuthoring('signed-in', { ...entry, action: 'denied' }, GLOBAL, null)).not.toContain('book-write-review');
});

test('Book review invitations target the current place directly and preserve the regional return', () => {
  const entry = { state: 'current', policy: { title: 'Reviews', revision: '1' }, action: 'allowed' } as const;
  for (const place of [GLOBAL, boardId]) {
    const document = renderedDocument(renderAuthoring('signed-in', entry, place));
    const link = document.querySelector('a[data-slot=book-write-review]')!;
    const composer = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    expect(composer.pathname).toBe(`/en/subjects/${subjectId}/publish/${place}/review`);
    expect(composer.searchParams.has('audienceId')).toBe(false);
    expect(composer.searchParams.get('returnTo')).toBe(
      `${returnTo}${place === GLOBAL ? '' : '?realm=' + place}#subject-community-reviews`,
    );
    expect(document.querySelector('textarea, #review-realm-heading')).toBeNull();
  }
  const guest = renderedDocument(renderAuthoring('signed-out', entry));
  expect(guest.querySelector('a[data-slot=book-write-review]')?.getAttribute('href')).toStartWith('/auth/sign-in?');
  expect(renderAuthoring('signed-in', { ...entry, action: 'denied' })).not.toContain('book-write-review');
  expect(renderAuthoring('signed-in', { state: 'concealed' })).not.toContain('book-write-review');
  expect(renderAuthoring('signed-out', undefined)).not.toContain('book-write-review');
});

test('half-point scores represent valid native choices and retain an exact current rating and clear action', () => {
  expect(isStarRating(question)).toBe(true);
  expect(isStarRating({ ...question, scale: { min: 1, max: 11, displayStep: 2 } })).toBe(false);
  expect(isStarRating({ ...question, scale: { min: 0, max: 24, displayStep: 2 } })).toBe(false);
  expect(isStarRating({ ...question, id: boardId })).toBe(false);
  const html = renderToStaticMarkup(
    <RatingControlView
      question={question}
      subjectId={subjectId}
      locale="en"
      returnTo={returnTo}
      state={{ kind: 'ready', units: 15 }}
      pending={false}
      failure={null}
      onSet={() => {}}
      onClear={() => {}}
      inDialog
    />,
  );
  const document = renderedDocument(html);
  const slider = document.querySelector('[data-slot=star-rating] input[type=range]')!;
  expect(slider.getAttribute('aria-valuetext')).toBe('7.5 / 10');
  expect(document.body.textContent).toContain('Clear your rating');
});
