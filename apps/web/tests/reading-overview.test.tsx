import { expect, mock, test } from 'bun:test';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import {
  readingOverviewExample,
  type ReadingExampleDomain,
  type ReadingExampleState,
  type ReadingOverviewExample,
} from '../src/kernel/fake/reading-overview';
import { communityAuthor, communityThread, communityThreadPage } from '../src/kernel/fake/subject-community';
import { pageContext } from '../src/features/pages/page-model';
import { withComposedCommunity } from '../src/features/pages/subject-community';
import { ratingsFixtures } from '../src/kernel/fake/ratings';
import { BookShelfLink } from '../src/books/catalogue/shelf-link';
import { hostedBookSubjectHref } from '../src/books/reader/address';
import { LiteraryReader } from '../src/features/catalogue/literary-reader/view';
import { LiteraryOverviewDestinations } from '../src/features/catalogue/literary-reader/overview';
import { literaryWorkIdentity } from '../src/features/catalogue/literary-reader/model';
import { literaryAddress } from '../src/features/catalogue/literary-reader/navigation';
import { bookContentsChaptersFragment, subjectVisitReturn } from '../src/features/pages/subject-visit-return';
import { subjectTabs } from '../src/features/pages/views';
import { threadLocation } from '../src/threads/thread-href';
import { ReadingCommunity } from '../src/features/pages/reading-community';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { CandidateValue } from '../src/features/pages/scalar-value';
import { ReadingOverviewContext } from '../src/features/pages/reading-overview';
import { m } from '../src/paraglide/messages.js';
import { PageVisitBinding } from '../src/subject/page-visit-binding';
import { LibraryApplicationBoundary } from '../src/session/library-application';

mock.module('cloudflare:workers', () => ({ env: {} }));
const [
  { SubjectPage },
  { SubjectLibrarySlot },
  { RatingsPreviewContext },
  { GameReader },
  { ScreenProfileReader },
  { ScreenReadingBoundary },
  { WorkReadingBinding },
  { SubjectHeaderActions },
] = await Promise.all([
  import('../src/features/pages/subject'),
  import('../src/library/subject-slot-view'),
  import('../src/features/pages/subject-ratings-view'),
  import('../src/features/catalogue/game-reader/view'),
  import('../src/features/catalogue/screen-profile-reader'),
  import('../src/features/pages/data'),
  import('../src/features/pages/work-reading-binding'),
  import('../src/features/pages/subject-reactions-view'),
]);

async function renderPage(
  domain: ReadingExampleDomain,
  state: ReadingExampleState = 'rich',
  prepare?: (fixture: ReadingOverviewExample) => Promise<void>,
) {
  const fixture = readingOverviewExample(domain, state);
  await prepare?.(fixture);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-out' });
  client.setQueryData(['exposure', 'anonymous'], ['personal_library']);
  const rating = ratingsFixtures[state === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'].preview;
  const content: ReactNode = (
    <PageVisitBinding>
      <LibraryApplicationBoundary>
        <RatingsPreviewContext.Provider value={rating}>
          <SubjectPage
            page={fixture.page}
            view="overview"
            locale="en"
            messages={subjectPageMessages()}
            tabs={subjectTabs(fixture.page)}
            tabLabels={viewTabLabels()}
            renderJsonLd={false}
            actions={({ id, type }) => (
              <SubjectHeaderActions
                id={id}
                reactions={null}
                signedIn={false}
                returnTo={`/en/subjects/${id}`}
                verification={{ sitekey: '', scriptUrl: '' }}
              >
                <SubjectLibrarySlot
                  subject={{ id, type, label: fixture.identity.title }}
                  locale="en"
                  data={{
                    session: 'signed-out',
                    csrfToken: null,
                    entryAvailable: false,
                    entry: null,
                    publicCollections: null,
                    publicCollectionsNext: null,
                    collectionsLoaded: false,
                    collections: null,
                    labels: null,
                  }}
                />
              </SubjectHeaderActions>
            )}
          />
        </RatingsPreviewContext.Provider>
      </LibraryApplicationBoundary>
    </PageVisitBinding>
  );
  const router = createRouter({
    routeTree: createRootRoute({ component: () => content }),
    history: createMemoryHistory({ initialEntries: [`/en/subjects/${fixture.identity.id}`] }),
  });
  await router.load();
  try {
    return {
      fixture,
      html: renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      ),
    };
  } finally {
    client.clear();
  }
}

function hostedWorkLink(fixture: ReadingOverviewExample) {
  const origin = literaryAddress({
    id: fixture.identity.id,
    label: fixture.identity.title,
    context: fixture.page.context,
    view: 'overview',
    locale: 'en',
  });
  return hostedBookSubjectHref(fixture.identity.id, 'en', undefined, origin).replaceAll('&', '&amp;');
}

for (const domain of ['book', 'game', 'anime'] as const) {
  test(`${domain} complete Overview leads with one identity, native actions, reading and a bounded review preview`, async () => {
    const { html, fixture } = await renderPage(domain);
    const header = html.indexOf('data-slot="subject-header"');
    const summary = html.indexOf('data-slot="subject-summary"');
    const reviews = html.indexOf('data-slot="review-list"');
    const community = html.indexOf('data-slot="reading-community"');
    const tools = html.indexOf('data-slot="reading-overview-tools"');
    expect(html.match(/data-slot="subject-header"/g)).toHaveLength(1);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(fixture.identity.title);
    expect(header).toBeGreaterThan(-1);
    expect(summary).toBeGreaterThan(header);
    const ratings = html.indexOf('data-slot="work-ratings"');
    expect(ratings).toBeGreaterThan(summary);
    expect(html.match(/id="work-ratings"/g)).toHaveLength(1);
    if (domain === 'book') {
      const personal = html.indexOf('id="book-ratings-and-reviews"');
      expect(html.slice(header, summary)).toContain('href="#book-ratings-and-reviews"');
      expect(personal).toBeGreaterThan(summary);
      expect(reviews).toBeGreaterThan(personal);
      expect(ratings).toBeGreaterThan(reviews);
      expect(ratings).toBeLessThan(html.indexOf('data-slot="subject-review"'));
    } else {
      expect(reviews).toBeGreaterThan(ratings);
    }
    expect(community).toBeGreaterThan(reviews);
    expect(tools).toBeGreaterThan(community);
    expect(html).toContain('data-slot="subject-library-actions"');
    expect(html.slice(header, summary).match(/href="#work-ratings"/g)).toHaveLength(1);
    expect(html).toContain('1,203');
    expect(html).toContain('A quiet story with a lasting afterglow');
    expect(html).toContain('A place I wanted to return to');
    expect(html.includes('Notes for a second visit')).toBe(domain === 'book');
    const review = fixture.page.community!.regions.review!;
    if (review.state !== 'ready') throw new Error('Expected a review preview');
    expect(review.threads[0]!.licence).toBe('CC-BY-4.0');
    expect(html).toContain(`href="${threadLocation('en', review.threads[0]!)}"`);
    expect(html).not.toContain('data-slot="community-licence"');
    expect(html).toContain('Read more');
    expect(html).toMatch(/<details data-slot="reading-overview-tools"[^>]*>/);
    expect(html).not.toMatch(/<details data-slot="reading-overview-tools"[^>]* open/);
    const offered = subjectTabs(fixture.page).map(({ view }) => view);
    expect(offered).toContain('relations');
    if (domain === 'book') {
      expect(offered).toContain('editions');
      expect(offered).toContain('contents');
      const disclosure = html.indexOf('data-slot="book-details-disclosure"');
      const bar = html.indexOf('data-slot="view-tabs"');
      expect(disclosure).toBeGreaterThan(summary);
      expect(bar).toBeGreaterThan(disclosure);
      expect(html.slice(disclosure, bar)).toContain('data-slot="subject-list"');
      expect(html).toContain('data-slot="literary-overview-destinations"');
      expect(html).toContain(`href="${hostedWorkLink(fixture)}"`);
      expect(html).toContain('href="/en/library?type=schema%3ABook"');
    } else {
      expect(html).not.toContain('data-slot="subject-list"');
    }
  });

  test(`${domain} sparse and failed sections preserve reading and expose native empty or retry states`, async () => {
    const sparse = await renderPage(domain, 'sparse');
    expect(sparse.html).toContain(sparse.fixture.identity.title);
    expect(sparse.html).toContain(m.subject_reviews_empty());
    expect(sparse.html).not.toContain('A quiet story with a lasting afterglow');
    expect(sparse.html).not.toContain('1,203');
    const failed = await renderPage(domain, 'section-failure');
    expect(failed.html).toContain(failed.fixture.identity.title);
    expect(failed.html).toContain('data-slot="subject-summary"');
    expect(failed.html).toContain(m.subject_section_failed());
    expect(failed.html).toContain('data-slot="retry"');
    expect(failed.html).not.toContain('HTTP 503');
    expect(failed.html).toContain('data-slot="reading-overview-tools"');
  });
}

test('Book Overview keeps admitted bibliography and reading destinations after catalogue metadata times out', async () => {
  const { includeReleasedWorkCatalogue } = await import('../src/features/pages/subject-page-composition');
  const retiredLabel = 'Old catalogue word count label';
  const { html, fixture } = await renderPage('book', 'rich', async (fixture) => {
    const { catalogue, ...current } = fixture.page;
    const { subject } = fixture.publicRead;
    const signal = new AbortController().signal;
    const client = {
      definitions: {
        releases: ({ digest }: { digest: string }) => ({
          async get(options: { fetch: { signal: AbortSignal } }) {
            expect(digest).toBe(subject.release);
            expect(options.fetch.signal).toBe(signal);
            throw new DOMException('Catalogue read timed out', 'TimeoutError');
          },
        }),
      },
    } as unknown as KernelClient;
    const page = await includeReleasedWorkCatalogue(client, current, subject, undefined, signal);
    expect(page.catalogue).toEqual({ state: 'unavailable', type: subject.type });
    expect(page.reads).toBe(current.reads);

    const definitions = catalogue!.definitions!;
    fixture.page = {
      ...page,
      catalogue: {
        ...page.catalogue!,
        definitions: {
          ...definitions,
          properties: {
            ...definitions.properties,
            'schema:wordCount': { ...definitions.properties['schema:wordCount']!, labels: { en: retiredLabel } },
          },
        },
      },
    };
  });
  const editions = literaryAddress({
    id: fixture.identity.id,
    label: fixture.identity.title,
    locale: 'en',
    view: 'editions',
    context: fixture.page.context,
  });
  expect(html).toContain(fixture.identity.title);
  expect(html).toContain('Mira Chen');
  expect(html).toContain(`href="${hostedWorkLink(fixture)}"`);
  expect(html).toContain(`href="${editions}"`);
  expect(html).toContain(m.literary_grain_unavailable());
  expect(html).not.toContain(retiredLabel);
  expect(html).not.toContain('href="/en/library?type=schema%3ABook"');
});

test('community destinations retain population and return, distinguish supplied counts and omit closed views', () => {
  const base = '/en/subjects/00000000-0000-4000-8000-000000007803/the-last-observatory';
  const realm = '00000000-0000-4000-8000-000000000001';
  const returnTo = `${base}#subject-heading`;
  const navigation = { base, locale: 'en', realm, returnTo, labels: viewTabLabels() };
  const html = renderToStaticMarkup(
    <ReadingCommunity
      {...navigation}
      tabs={[
        { view: 'overview' },
        { view: 'reviews' },
        { view: 'discussion', count: { value: 0, relation: 'exact' } },
        { view: 'lists', count: { value: 1234, relation: 'lower_bound' } },
      ]}
    />,
  );
  for (const view of ['reviews', 'discussion', 'lists']) {
    expect(html).toContain(`href="${base}/${view}?realm=${realm}&amp;via=${encodeURIComponent(returnTo)}"`);
  }
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  expect(text).toBe('Join the conversation Discussion 0 Reviews Lists 1,234+');
  expect(html).not.toContain('/questions');
  expect(renderToStaticMarkup(<ReadingCommunity {...navigation} tabs={[{ view: 'details' }]} />)).toBe('');
});

test('Questions is available only on the matching Subject with a ready Global discussion', () => {
  const base = '/en/subjects/00000000-0000-4000-8000-000000007803/the-last-observatory';
  const realm = '00000000-0000-4000-8000-000000000001';
  const community = readingOverviewExample('anime').page.community!;
  const navigation = { base, locale: 'en', labels: viewTabLabels(), tabs: [{ view: 'discussion' } as const] };
  const render = (address: string, data = community) =>
    renderToStaticMarkup(<ReadingCommunity {...navigation} base={address} community={data} />);
  const discussion = community.regions.discussion;
  if (discussion?.state !== 'ready') throw new Error('Expected a Global discussion preview');
  expect(render(base)).toContain(`href="${base}/questions"`);
  expect(render('/en/zones/books/subjects/work')).not.toContain('/questions');
  expect(render('/en/subjects/00000000-0000-4000-8000-000000007802/harbour-lights')).not.toContain('/questions');
  expect(render(base, { ...community, regions: {} })).not.toContain('/questions');
  for (const state of ['loading', 'closed', 'unavailable', 'expired'] as const) {
    expect(render(base, { ...community, regions: { discussion: { state } } })).not.toContain('/questions');
  }
  const scoped = { ...discussion.context, place: { kind: 'realm' as const, id: realm, title: 'Library' } };
  expect(render(base, { ...community, regions: { discussion: { ...discussion, context: scoped } } })).not.toContain(
    '/questions',
  );
  expect(renderToStaticMarkup(<ReadingCommunity {...navigation} realm={realm} community={community} />)).not.toContain(
    '/questions',
  );
});

test('a hosted chapter returns to the selected online Contents with its public window', () => {
  const book = '/en/subjects/00000000-0000-4000-8000-000000007803/the-last-observatory';
  const address =
    book +
    '/contents?node=series-works&streamProperty=wdt%3AP179&streamDirection=inverse&cursor=page&focus=series-works%3Arow';
  expect(subjectVisitReturn(address + bookContentsChaptersFragment, 'en')).toBe(address + bookContentsChaptersFragment);
  expect(subjectVisitReturn(book + bookContentsChaptersFragment, 'en')).toBeUndefined();
});

test('reading overviews leave review previews to the mounted review section', async () => {
  for (const domain of ['book', 'game', 'anime'] as const) {
    const { html } = await renderPage(domain);
    const community = /<nav\b[^>]*data-slot="reading-community"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0];
    expect(html).toContain('data-slot="review-list"');
    expect(community).toContain('data-view="discussion"');
    expect(community).toMatch(/href="\/en\/subjects\/[^"]+\/questions"/);
    expect(community).toContain(m.subject_questions());
    const bar = /<nav\b[^>]*data-slot="view-tabs"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0];
    expect(bar).toContain('aria-current="page"');
    expect(bar).not.toContain('/questions');
    expect(html.match(/href="[^"]+\/questions"/g)).toHaveLength(1);
    expect(community).not.toContain('data-view="reviews"');
  }
});

test.each([
  ['schema:Book', 10, 'native-next', '10+', 10],
  ['schema:BookSeries', 9, null, '9', 9],
  ['bf:Instance', 10, null, '10', 10],
  ['schema:VideoGame', 6, 'native-next', undefined, 3],
] as const)(
  'mounted %s Overview displays its admitted native review window',
  async (type, length, next, count, visible) => {
    const requests: URL[] = [];
    const client = createKernelClient('https://kernel.invalid', {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(new URL(new Request(input, init).url));
        return Response.json({ accounts: [communityAuthor] });
      }) as typeof fetch,
    });
    const { html, fixture } = await renderPage(
      type === 'schema:VideoGame' ? 'game' : 'book',
      'rich',
      async (fixture) => {
        const { identity, page, publicRead } = fixture;
        publicRead.subject.type = type;
        page.catalogue!.type = type;
        const subject = { id: identity.id, label: identity.title };
        const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
        for (const [key, read] of Object.entries(plan.reads)) {
          if (read.kind !== 'subjectThreads' || read.threadKind !== 'review') continue;
          const thread = communityThread('review', false, subject);
          const rows = Array.from({ length }, (_, index) => ({
            ...thread,
            title: `Bounded review ${String(index + 1).padStart(2, '0')}`,
          }));
          page.reads[key] = { status: 200, body: communityThreadPage('review', subject, rows, next, read.place) };
        }
        const result = await withComposedCommunity(client, { kind: 'page', page });
        if (result.kind !== 'page' || !result.page.community) throw new Error('Expected the composed community');
        page.community = result.page.community;
      },
    );
    const section = /<section\b[^>]*data-slot="review-list"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0];
    expect(section).toBeDefined();
    expect(new Set(section!.match(/Bounded review \d{2}/g)).size).toBe(visible);
    expect(section).toMatch(/<a[^>]*data-slot="see-all"[^>]*href="\/en\/subjects\/[^"]+\/reviews"/);
    expect(subjectTabs(fixture.page).find(({ view }) => view === 'reviews')?.count).toEqual(
      count === undefined ? undefined : { value: length, relation: next ? 'lower_bound' : 'exact' },
    );
    if (count !== undefined)
      expect(section).toContain(
        m.subject_book_review_window({ first: '1', last: String(visible), count: String(count) }),
      );
    expect(requests.map(({ pathname }) => pathname)).toEqual(['/v1/accounts']);
  },
);

test('community previews link directly to admitted first-page titles and leave cursor pages at the destination', () => {
  const { page, identity } = readingOverviewExample('anime');
  const community = page.community!;
  const region = community.regions.review!;
  if (region.state !== 'ready') throw new Error('expected a native review');
  const thread = region.threads[0]!;
  const navigation = {
    base: '/en/subjects/work',
    locale: 'en',
    labels: viewTabLabels(),
    tabs: [{ view: 'reviews' } as const],
  };
  const href = threadLocation('en', thread);
  const preview = renderToStaticMarkup(<ReadingCommunity {...navigation} community={community} />);
  expect(preview).toContain(`href="${href}"`);
  expect(preview).toContain(thread.title!);
  const continued = renderToStaticMarkup(
    <ReadingCommunity
      {...navigation}
      community={{
        ...community,
        regions: {
          review: {
            ...region,
            request: {
              kind: 'subjectThreads',
              id: identity.id,
              threadKind: 'review',
              place: region.context.place.id,
              limit: 20,
              cursor: 'next',
            },
          },
        },
      }}
    />,
  );
  expect(continued).not.toContain(href);
  expect(continued).toContain('data-view="reviews"');
});

test('shelf links preserve admitted names and languages while both literary consumers use human fallback guidance', () => {
  const fixture = readingOverviewExample('book');
  const labelled = renderToStaticMarkup(<BookShelfLink locale="en" type="schema:Book" label="文学" language="ja" />);
  expect(labelled).toContain('<span lang="ja">文学</span>');
  const fallback = m.books_catalogue_shelf();
  const link = renderToStaticMarkup(<BookShelfLink locale="en" type="schema:Book" />);
  expect(link).toContain(fallback);
  expect(link.replace(/<[^>]+>/g, '')).not.toContain('schema:Book');
  const reader = renderToStaticMarkup(
    <LiteraryReader
      locale="en"
      identity={literaryWorkIdentity(fixture.publicRead.subject, 'en')}
      shelfType="schema:Book"
    />,
  );
  const overview = renderToStaticMarkup(
    <LiteraryOverviewDestinations
      locale="en"
      subject={fixture.identity.id}
      label={fixture.identity.title}
      hostedReader
      shelfType="schema:Book"
      views={[{ view: 'contents' }, { view: 'editions' }, { view: 'relations' }]}
    />,
  );
  for (const html of [reader, overview]) {
    expect(html).toContain(fallback);
    expect(html.replace(/<[^>]+>/g, '')).not.toContain('schema:Book');
  }
  // Shelf destinations accept the native public-Type grammar independently of profile-specific state controls.
  expect(renderToStaticMarkup(<BookShelfLink locale="en" type="schema:Person" />)).toContain(
    'href="/en/library?type=schema%3APerson"',
  );
  expect(renderToStaticMarkup(<BookShelfLink locale="en" type="not a Type" />)).toBe('');
});

test('literary Explore uses one current canonical address and only the supplied counts for each destination', async () => {
  const { html: page, fixture } = await renderPage('book');
  const explore = page.match(/<nav [^>]*data-slot="literary-overview-destinations"[^>]*>.*?<\/nav>/s)?.[0];
  const editions = literaryAddress({
    id: fixture.identity.id,
    label: fixture.identity.title,
    locale: 'en',
    view: 'editions',
    context: fixture.page.context,
  });
  expect(explore).toContain(`href="${editions}"`);

  const realm = '0192f3a0-6c1e-7b2a-9d4e-000000000804';
  const context = { id: realm, population: { kind: 'realm' as const, id: realm, title: 'Literary Realm' } };
  const html = renderToStaticMarkup(
    <LiteraryOverviewDestinations
      locale="en"
      subject={fixture.identity.id}
      label="The River Cycle"
      series
      realm={realm}
      context={context}
      views={[
        { view: 'contents', count: { value: 8, relation: 'exact' } },
        { view: 'editions', count: { value: 1234, relation: 'lower_bound' } },
        { view: 'relations' },
      ]}
    />,
  );
  const path = `/en/subjects/${fixture.identity.id}/the-river-cycle`;
  const query = `?realm=${realm}&amp;context=${realm}`;
  expect(html).toContain(`href="${path}/contents${query}#literary-reader"`);
  expect(html).toContain(`href="${path}/editions${query}#literary-reader"`);
  expect(html).toContain(`href="${path}/relations${query}"`);
  expect(html).toContain(m.book_contents_published_volumes());
  expect(html).toContain('>8</span>');
  expect(html).toContain('>1,234+</span>');
  expect(html.match(/tabular-nums/g)).toHaveLength(2);
  expect(html).not.toMatch(/(?:cursor|node|history)=/);
});

test('compact Game and Anime readers keep their native facts, natural dates and detailed destinations', async () => {
  const { gameExample } = await import('../src/features/catalogue/game-reader/examples');
  const game = gameExample();
  const ready = await game.read(game.address);
  const gameClient = new QueryClient();
  const gameHtml = renderToStaticMarkup(
    <QueryClientProvider client={gameClient}>
      <ReadingOverviewContext.Provider value={true}>
        <WorkReadingBinding>
          <GameReader
            {...game.address}
            locale="en"
            source={game}
            reader={null}
            transport={game.read}
            initial={ready}
            compact
          />
        </WorkReadingBinding>
      </ReadingOverviewContext.Provider>
    </QueryClientProvider>,
  );
  gameClient.clear();
  expect(gameHtml).toContain('Windows');
  expect(gameHtml).toContain('May 2024');
  expect(gameHtml).toContain('Harbour trial');
  expect(gameHtml).toMatch(/<details data-slot="game-release-destination"[^>]*>/);
  expect(gameHtml).not.toMatch(/<details data-slot="game-release-destination"[^>]* open/);
  const anime = readingOverviewExample('anime');
  const row = anime.links.links[0]!;
  const animeHtml = renderToStaticMarkup(
    <ReadingOverviewContext.Provider value={true}>
      <ScreenReadingBoundary>
        <ScreenProfileReader
          compact
          locale="en"
          release={anime.release}
          public={anime.publicRead}
          episodeRead={{
            ok: true,
            state: 'ready',
            next: null,
            entries: [
              {
                id: row.subject,
                type: 'schema:TVSeason',
                label: 'Season One',
                language: 'en',
                typeLabel: { text: 'Season', lang: 'en' },
                membershipId: row.statement,
                statement: row.assertion,
                related: {},
                holderId: row.subject,
                parentId: anime.identity.id,
                context: anime.publicRead.subject.context,
              },
            ],
          }}
        />
      </ScreenReadingBoundary>
    </ReadingOverviewContext.Provider>,
  );
  expect(animeHtml).toContain('Season One');
  expect(animeHtml).toContain('May 16, 2024');
  expect(animeHtml).toContain('山田 葵');
  expect(animeHtml).toContain('data-slot="screen-reading-details"');
  expect(animeHtml).not.toContain(m.screen_intro());
});

test('Overview dates preserve supplied precision and retain native presentation for out-of-range years and uncertainty', () => {
  const renderDate = (time: string, precision: number, extra = {}) =>
    renderToStaticMarkup(
      <ReadingOverviewContext.Provider value={true}>
        <CandidateValue
          locale="en"
          related={{}}
          snak={{
            property: { id: 'schema:datePublished', data_type: 'time' },
            value: {
              type: 'value',
              content: { time, precision, calendarmodel: 'http://www.wikidata.org/entity/Q1985727', ...extra },
            },
          }}
        />
      </ReadingOverviewContext.Provider>,
    );
  expect(renderDate('+2024-00-00T00:00:00Z', 9)).toMatch(/datetime="2024"/i);
  expect(renderDate('+2024-05-00T00:00:00Z', 10)).toContain('May 2024');
  expect(renderDate('+2024-05-00T00:00:00Z', 10)).not.toContain('May 1,');
  expect(renderDate('+1000000000000000-00-00T00:00:00Z', 9)).toContain('+1000000000000000');
  const uncertain = renderDate('+2024-05-16T00:00:00Z', 11, { before: 2, after: 3 });
  expect(uncertain).not.toContain('<time');
  expect(uncertain).toContain('+2024-05-16');
});
