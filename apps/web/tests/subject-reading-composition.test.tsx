import { expect, mock, test } from 'bun:test';
import { renderedDocument } from './support/rendered-document';
import { renderSubject } from './helpers/subject-render';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { createRecordedKernelFetch, createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { gameShowcasePage } from '../src/kernel/fake/game-showcase';
import { quayPackRelease } from '../src/kernel/fixtures/game-showcase';
import { withComposedCommunity } from '../src/features/pages/subject-community';
import type { SubjectPageData } from '../src/features/pages/subject';
import { PageReadError } from '../src/features/pages/page-read-failure';
import { m } from '../src/paraglide/messages.js';
import recordedPage from '../src/kernel/recorded/subject-page.json';
import { continuationSubject } from '../src/kernel/fake/view-continuation';
import { subjectTabs } from '../src/features/pages/views';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { subjectHref } from '../src/subject/subject-href';
import { parseFactsPublicVisit } from '../src/features/catalogue/facts-public-visit';
import { parseRelationPublicVisit } from '../src/features/catalogue/relation-public-visit';
import { parseTermsPublicVisit } from '../src/features/catalogue/terms-public-visit';
import { screenProfileFixture } from '../src/kernel/fake/catalogue-screen-profile';
import { ScreenReadingBoundary } from '../src/features/pages/screen-reading-boundary';
import { readingOverviewExample } from '../src/kernel/fake/reading-overview';
import { ratingsFixtures } from '../src/kernel/fake/ratings';
import { suppliedRatingSources } from '../src/features/pages/subject-ratings';
import { RatingsPreviewContext, RatingsRecoveryContext } from '../src/features/pages/subject-ratings-view';
import { RatingControlContext } from '../src/features/pages/rating-control-context';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { loadSubjectPage, SubjectPage, subjectBody, subjectPageTitle, pageContext } =
  await import('../src/features/pages/subject');
const { loadViewPages, SubjectFrame, subjectFrame, SubjectViewPage } =
  await import('../src/features/pages/subject-frame');
const { ScreenProfileReader } = await import('../src/features/catalogue/screen-profile-reader');
const messages = subjectPageMessages('en');
const labels = viewTabLabels();
const sources = suppliedRatingSources(ratingsFixtures['subject-ratings-global'].preview);

function overviewHref(page: SubjectPageData) {
  return subjectHref({ id: page.subject!, label: subjectPageTitle(page, 'en') }, 'en').href;
}

async function renderPage(
  page: SubjectPageData,
  rating?: typeof sources,
  session: 'signed-in' | 'signed-out' = 'signed-out',
) {
  const returnTo = overviewHref(page);
  const reading = (
    <SubjectPage
      page={page}
      locale="en"
      messages={messages}
      currentHref={returnTo}
      tabs={subjectTabs(page)}
      tabLabels={labels}
      invitation={m.subject_empty()}
      renderJsonLd={false}
    />
  );
  const content = rating ? (
    <RatingsPreviewContext.Provider value={rating}>
      <RatingsRecoveryContext.Provider value={() => {}}>
        <RatingControlContext.Provider
          value={{ subjectId: page.subject!, locale: 'en', returnTo, session, own: undefined }}
        >
          {reading}
        </RatingControlContext.Provider>
      </RatingsRecoveryContext.Provider>
    </RatingsPreviewContext.Provider>
  ) : (
    reading
  );
  return renderedDocument(await renderSubject(content, returnTo));
}

test('screen overview uses its released reader label and description instead of a schema identifier or editorial prompt', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const loaded = await fixture.transport.load();
  if (!loaded.ok || !loaded.public) throw new Error('Expected the admitted anime Subject');
  const type = loaded.release.types['schema:TVSeries']!;
  const label = type.labels.en!;
  const description = type.descriptions!.en!;
  const href = subjectHref({ id: loaded.public.subject.id, label: loaded.public.subject.labels.en! }, 'en').href;
  const document = renderedDocument(
    await renderSubject(
      <ScreenReadingBoundary>
        <ScreenProfileReader locale="en" release={loaded.release} public={loaded.public} />
      </ScreenReadingBoundary>,
      href,
    ),
  );
  const profile = document.querySelector('[data-slot="screen-profile-reader"]')!;
  expect(profile.querySelector('h2 [lang="en"]')?.textContent).toBe(label[0]!.toLocaleUpperCase('en') + label.slice(1));
  expect([...profile.querySelectorAll('p[lang="en"]')].some((p) => p.textContent === description)).toBe(true);
  expect(profile.textContent).not.toContain('schema:TVSeries');
});

test('a Realm-only Book does not show a site-wide rating under the cover or in reviews', async () => {
  const { page } = readingOverviewExample('book');
  const id = '0192f3a0-6c1e-7b2a-9d4e-000000000804';
  const read = await renderPage(
    { ...page, context: { id, population: { kind: 'realm', id, title: 'Literary Realm' } } },
    sources,
  );
  expect(read.querySelector('[data-slot=book-cover-rail]')).not.toBeNull();
  expect(read.querySelector('[data-slot=review-list]')).not.toBeNull();
  expect(read.getElementById('book-ratings-and-reviews')).toBeNull();
  expect(read.querySelector('[data-slot=work-rating-headline], [data-slot=star-rating]')).toBeNull();
});

test('the Book overview offers review creation once, while retaining denied advice by the list', async () => {
  const { page } = readingOverviewExample('book');
  const review = page.community!.regions.review!;
  if (review.state !== 'ready') throw new Error('Expected a ready Book review list');
  review.entry = { state: 'current', policy: { title: 'Reviews', revision: '1' }, action: 'sign-in' };
  const guest = await renderPage(page, sources);
  expect(guest.querySelectorAll('[data-slot=book-write-review]')).toHaveLength(1);
  expect(guest.querySelector('[data-slot=review-list] [data-slot=community-entry]')).toBeNull();
  // Anonymous review admission is independent of whether this work has a personal rating control.
  const unrated = await renderPage(page);
  const signIn = unrated.querySelectorAll('[data-slot=book-write-review]');
  expect(signIn).toHaveLength(1);
  expect(signIn[0]!.getAttribute('href')).toStartWith('/auth/sign-in?');
  review.entry.action = 'denied';
  const denied = await renderPage(page, sources);
  expect(denied.querySelector('[data-slot=book-write-review]')).toBeNull();
  expect(denied.querySelector('[data-slot=review-list] [data-slot=community-entry-denied]')).not.toBeNull();
});

test('the Game overview pairs the signed-in review action with its public preview and exact return', async () => {
  const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const result = await withComposedCommunity(client, { kind: 'page', page: gameShowcasePage() });
  if (result.kind !== 'page') throw new Error('Expected the Game overview');
  const { page } = result;
  const document = await renderPage(page, sources, 'signed-in');
  const link = document.querySelector('#book-ratings-and-reviews a#write-review')!;
  const composer = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
  expect(composer.pathname).toBe(`/en/subjects/${page.subject}/publish/${PAGE_GLOBAL_CONTEXT}/review`);
  const reviews = document.querySelector('[data-slot=review-list]')!;
  expect(composer.searchParams.get('returnTo')).toBe(`${overviewHref(page)}#${reviews.id}`);
  expect(reviews.querySelector('[data-slot=subject-review]')).not.toBeNull();
  expect(document.querySelectorAll('a[href*="/publish/"][href*="/review"]')).toHaveLength(1);
});

for (const domain of ['book', 'game', 'anime'] as const) {
  test(`${domain} keeps public ratings and the signed-out rating action independent when a source fails`, async () => {
    const { page } = readingOverviewExample(domain);
    const read = await renderPage(page, sources);
    const facts = read.querySelector(
      `[data-slot="${domain === 'book' ? 'subject-summary' : domain === 'game' ? 'game-work' : 'screen-profile-reader'}"]`,
    )!;
    const ratings = read.getElementById('book-ratings-and-reviews')!;
    const reviews = read.querySelector('[data-slot="review-list"]')!;
    expect(facts.compareDocumentPosition(ratings) & 4).toBeTruthy();
    expect(ratings.compareDocumentPosition(reviews) & 4).toBeTruthy();
    const action = '[data-slot="rating-control-reserved"] a[href^="/auth/sign-in?"]';
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(overviewHref(page))}`;
    expect(ratings.querySelector(action)).toBeNull();
    const heroRating = read.querySelector(`[data-slot="subject-primary-actions"] ${action}`);
    expect(heroRating?.getAttribute('href')).toBe(signIn);
    const expectedScore = '8.40';
    const publicScore = domain === 'book' ? '#work-ratings' : '#work-ratings [data-slot="public-rating-figure"]';
    expect(read.querySelectorAll('#work-ratings')).toHaveLength(1);
    const figure = read.querySelector('#work-ratings')!;
    expect(ratings.compareDocumentPosition(figure) & 4).toBeTruthy();
    expect(figure.compareDocumentPosition(reviews) & 4).toBeTruthy();
    expect(read.querySelector(publicScore)?.textContent).toContain(expectedScore);

    for (const kind of ['failed', 'unavailable'] as const) {
      const partial = await renderPage(page, { ...sources, figure: { kind } });
      expect(partial.querySelector(action)?.getAttribute('href')).toBe(signIn);
      expect(partial.querySelector(publicScore)).toBeNull();
      const issue = partial.querySelector('[data-source="figure"]')!;
      expect(issue.getAttribute('data-state')).toBe(kind);
      expect(issue.querySelector('button')?.textContent).toBe(m.subject_section_retry());
    }
    if (domain === 'book') {
      const failedFeed = readingOverviewExample(domain, 'section-failure').page;
      const independent = await renderPage(failedFeed, sources);
      expect(independent.querySelector(publicScore)?.textContent).toContain(expectedScore);
      expect(independent.querySelector('[data-slot="review-list"]')?.getAttribute('data-state')).toBe('unavailable');
      expect(independent.querySelector('a[data-star-band], #write-review')).toBeNull();
      const empty = await renderPage(page, { ...sources, figure: { kind: 'absent' } });
      expect(
        empty.querySelector('[data-source="figure"], #work-ratings, [data-slot="work-rating-headline"]'),
      ).toBeNull();
      expect(empty.querySelector(action)?.getAttribute('href')).toBe(signIn);
      const noDistribution = await renderPage(page, { ...sources, global: { kind: 'failed' } });
      expect(noDistribution.querySelector(publicScore)?.textContent).toContain(expectedScore);
      expect(noDistribution.querySelector('[data-source="global"]')).toBeNull();
      expect(noDistribution.querySelector('[data-slot="work-rating-distribution"]')).toBeNull();
    }
    const unknown = await renderPage(page, { ...sources, question: { kind: 'unavailable' } });
    expect(unknown.querySelector('[data-source="question"][data-state="unavailable"] button')?.textContent).toBe(
      m.subject_section_retry(),
    );
    expect(unknown.querySelector(publicScore)?.textContent).toContain(expectedScore);
    expect(unknown.querySelector('[data-slot="rating-control-reserved"]')).toBeNull();
    const missing = await renderPage(page);
    expect(missing.querySelector('[data-slot="subject-summary"]')).not.toBeNull();
    expect(missing.querySelector('[data-slot="rating-control-reserved"], #work-ratings')).toBeNull();
  });
}

test('a package with an uncounted empty preview offers the Global graph before declaring any result', async () => {
  const page = structuredClone(gameShowcasePage(quayPackRelease.id));
  const subject = subjectBody(page)!.subject;
  delete subject.statements['rezics:requires'];
  delete subject.relationCounts['rezics:requires'];
  const reading = await renderPage(page);
  const section = reading.querySelector('section[aria-labelledby="package-dependencies"]');
  expect(section?.textContent).toContain(m.subject_package_dependencies());
  expect(section?.textContent).not.toContain(m.subject_relation_empty_page());
  subject.relationCounts['rezics:requires'] = 0;
  expect((await renderPage(page)).querySelector('#package-dependencies')).toBeNull();
});

function withoutOwnFacts() {
  const page = structuredClone(recordedPage) as unknown as SubjectPageData;
  const own = subjectBody(page)!.subject;
  own.statements = {};
  own.descriptions = {};
  own.relationCounts = {};
  return page;
}

test('The default Subject reader does not describe admitted incoming editions as title-only', async () => {
  const page = withoutOwnFacts();
  const incoming = await renderPage(page);
  const destination = `${overviewHref(page)}/editions`;
  const link = incoming.querySelector(`nav a[href="${destination}"]`)!;
  expect(link.textContent).toContain(labels.names.editions);
  expect(link.querySelector('[data-slot="count"]')?.textContent).toBe('2');
  expect(incoming.querySelector('[data-slot="invitation"]')).toBeNull();
  const empty = structuredClone(page);
  const plan = planReads(platformRegistry, empty.document as CompositionDocument, pageContext(empty));
  const editionKey = plan.nodes.editions!;
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'links' || read.kind === 'relations')
      empty.reads[key] = { status: 200, body: { [read.kind]: [], count: { value: 0, exact: true }, next: null } };
  }
  const invitation = await renderPage(empty);
  expect(invitation.querySelector('[data-slot="invitation"]')?.textContent).toContain(m.subject_empty());
  const first = '[data-slot="invitation"] a';
  const actions = [...invitation.querySelectorAll(first)].map(
    (link) => new URL(link.getAttribute('href')!, 'https://site.test'),
  );
  const base = overviewHref(empty);
  const subject = empty.subject!;
  expect(actions.map(({ pathname }) => pathname)).toEqual([`${base}/terms`, `${base}/edit`, `${base}/relation-edit`]);
  const [terms, facts, credits] = actions;
  const origin = { subject, context: PAGE_GLOBAL_CONTEXT, returnHref: `${base}#connections` };
  expect(parseTermsPublicVisit(terms!.search, subject, 'en')).toEqual({
    kind: 'origin',
    origin: { ...origin, locale: 'en', returnHref: `${base}?context=${PAGE_GLOBAL_CONTEXT}#connections` },
  });
  expect(parseFactsPublicVisit(facts!.search, subject, 'en', facts!.pathname)).toEqual({ kind: 'origin', origin });
  expect(parseRelationPublicVisit(credits!.search, subject, 'en', credits!.pathname)).toEqual({
    kind: 'origin',
    origin: { ...origin, locale: 'en' },
  });
  expect(invitation.querySelector('[data-slot="subject-contribute"] button')?.textContent).toContain(
    m.contribute_title(),
  );
  expect(invitation.querySelector(`nav a[href="${destination}"]`)).toBeNull();
  const described = structuredClone(empty);
  subjectBody(described)!.subject.descriptions = { en: 'A catalogue description' };
  expect((await renderPage(described)).querySelector('[data-slot="invitation"]')).toBeNull();
  const counted = structuredClone(empty);
  subjectBody(counted)!.subject.relationCounts = { 'schema:author': 1 };
  expect((await renderPage(counted)).querySelector('[data-slot="invitation"]')).toBeNull();

  for (const status of ['suppressed', 'unresolved'] as const) {
    const withheld = structuredClone(empty);
    subjectBody(withheld)!.subject.resolution = { 'schema:author': status };
    expect((await renderPage(withheld)).querySelector('[data-slot="invitation"]')).toBeNull();
  }
  const unavailable = structuredClone(empty);
  unavailable.catalogue = { state: 'unavailable', type: 'schema:Book' };
  expect((await renderPage(unavailable)).querySelector('[data-slot="invitation"]')).toBeNull();
  const scoped = structuredClone(empty);
  scoped.requestedRealm = '0193c000-0000-7000-8000-000000000103';
  expect((await renderPage(scoped)).querySelector(first)).toBeNull();
  const personal = structuredClone(empty);
  personal.requestedReader = '0193c000-0000-7000-8000-000000000104';
  expect((await renderPage(personal)).querySelector(first)).toBeNull();

  // None of these admitted/unknown results certifies that the subject has no relations.
  for (const result of [
    undefined,
    { status: 204, body: null },
    { status: 403, body: { reason: 'private rejection' } },
    { status: 503, body: { code: 'dependency_unavailable' } },
    { status: 200, body: { count: { value: 0, exact: true }, next: null } },
    { status: 200, body: { links: [], next: null } },
    { status: 200, body: { links: [], count: { value: 0, exact: false }, next: null } },
    { status: 200, body: { links: [], count: { value: 0, exact: true }, next: 'continue' } },
    { status: 200, body: { links: [{ subject: 'private-holder-id', summary: null }], next: null } },
  ]) {
    const unknown = structuredClone(empty);
    if (result) unknown.reads[editionKey] = result;
    else delete unknown.reads[editionKey];
    const uncertain = await renderPage(unknown);
    expect(uncertain.querySelector('[data-slot="invitation"]')).toBeNull();
    expect(uncertain.querySelector('[data-slot="subject-contribute"] button')).not.toBeNull();
    expect(uncertain.body.textContent).not.toMatch(/private-holder-id|private rejection|dependency_unavailable/);
  }
});

test('a failed public overview retries only the same anonymous page read and restores its edition destination', async () => {
  const { status: _status, ...response } = recordedPage;
  const requests: Request[] = [];
  const recoveryClient = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      return requests.length === 1
        ? Response.json({ code: 'dependency_unavailable' }, { status: 503 })
        : Response.json(response);
    }) as typeof fetch,
  });
  const retryRead = () => loadSubjectPage(recoveryClient, recordedPage.subject);
  const failure = await retryRead().catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(PageReadError);
  expect(failure).toMatchObject({ status: 503, code: 'dependency_unavailable', retryable: true });
  const recovered = await retryRead();
  if (recovered.kind !== 'page') throw new Error('Expected recovery of the original public page');
  const document = await renderPage(recovered.page);
  expect(document.querySelector(`nav a[href="${overviewHref(recovered.page)}/editions"]`)).not.toBeNull();
  expect(document.querySelector('[data-slot="invitation"]')).toBeNull();
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/v1/pages:read');
    expect(request.headers.has('authorization')).toBe(false);
    expect(await request.json()).toEqual({ target: { subject: recordedPage.subject }, languages: ['en'] });
  }
});

test('the editions destination owns a single continuation and replaces the first window at the terminal URL', async () => {
  const client = createKernelClient('https://kernel.invalid', { fetch: createRecordedKernelFetch() });
  const preview = await loadSubjectPage(client, continuationSubject.id);
  if (preview.kind !== 'page') throw new Error('Expected the large-data fixture page.');
  const currentHref = `${subjectHref(continuationSubject, 'en').href}/editions`;
  const bounded = await renderPage(preview.page);
  expect(bounded.querySelector('[data-slot="book-more-actions"] [data-slot="resource-details"]')).not.toBeNull();
  expect(bounded.querySelector('[data-slot="book-reading-lead"] [data-slot="subject-list"]')).toBeNull();
  expect(bounded.querySelector(`nav a[href="${currentHref}"]`)).not.toBeNull();
  const full = await loadViewPages(client, continuationSubject.id, 'editions');
  if (full.kind !== 'page') throw new Error('Expected the complete editions view.');
  expect(full.next).toBe('continuation-next');
  const frame = subjectFrame(full.overview, 'en');
  if (!frame) throw new Error('Expected the subject identity from the existing overview read.');
  const renderWindow = async (visit: typeof full, href: string) =>
    renderedDocument(
      await renderSubject(
        <SubjectViewPage
          page={visit.page}
          detailIdentity={subjectBody(visit.overview)}
          subjectLabel={continuationSubject.label}
          currentHref={href}
          selectedNode={visit.page.continuation?.node}
          selectedCursor={visit.page.continuation?.cursor}
          locale="en"
          messages={messages}
          view="editions"
          label={labels.names.editions}
          {...(visit.next ? { nextHref: `${currentHref}?node=${visit.node}&cursor=${visit.next}` } : {})}
          frame={
            <SubjectFrame
              frame={frame}
              locale="en"
              unlabelled={messages.unlabelled}
              tabs={subjectTabs(visit.overview)}
              tabLabels={labels}
              view="editions"
            />
          }
          renderJsonLd={false}
        />,
        href,
      ),
    );
  const complete = await renderWindow(full, currentHref);
  expect(complete.querySelectorAll('[data-slot="subject-header"]')).toHaveLength(1);
  expect([...complete.querySelectorAll('h1')].map((heading) => heading.textContent)).toEqual([labels.names.editions]);
  const editions = [...complete.querySelectorAll('[data-node="editions"] article a[href]')];
  expect(editions).toHaveLength(12);
  expect(new Set(editions.map((link) => link.getAttribute('href'))).size).toBe(12);
  expect(editions.some((link) => link.textContent === 'First edition 12')).toBe(true);
  const next = complete.querySelectorAll('a[rel="next"]');
  expect(next).toHaveLength(1);
  const url = new URL(next[0]!.getAttribute('href')!, 'https://site.test');
  expect(url.pathname).toBe(currentHref);
  expect(url.searchParams.get('cursor')).toBe('continuation-next');
  expect(url.searchParams.get('node')).toBe('editions');
  expect(complete.querySelector('nav [aria-current="page"]')?.getAttribute('href')).toBe(currentHref);

  const cursor = url.searchParams.get('cursor')!;
  const node = url.searchParams.get('node')!;
  const continued = await loadViewPages(client, continuationSubject.id, 'editions', 'en', cursor, { node });
  if (continued.kind !== 'page') throw new Error('Expected the next native edition window');
  expect(continued.page.continuation).toEqual({ node, cursor });
  const end = await renderWindow(continued, url.pathname + url.search);
  const later = [...end.querySelectorAll('[data-node="editions"] article a[href]')];
  expect(later).toHaveLength(3);
  expect(later.every((link) => link.textContent?.startsWith('Later edition '))).toBe(true);
  expect(end.querySelector('a[rel="next"]')).toBeNull();
});
