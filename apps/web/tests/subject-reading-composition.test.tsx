import { expect, mock, test } from 'bun:test';
import { type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { createRecordedKernelFetch } from '../src/kernel/fake';
import type { SubjectPageData } from '../src/features/pages/subject';
import { SubjectViewError } from '../src/subject/view-error';
import { m } from '../src/paraglide/messages.js';
import recordedPage from '../src/kernel/recorded/subject-page.json';
import { continuationSubject } from '../src/kernel/fake/view-continuation';
import { subjectTabs } from '../src/features/pages/views';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { subjectHref } from '../src/subject/subject-href';
import { screenProfileFixture } from '../src/kernel/fake/catalogue-screen-profile';
import { ScreenReadingBoundary } from '../src/features/pages/data';
import recordedSubject from '../src/kernel/recorded/subject.json';
import { readingOverviewExample } from '../src/kernel/fake/reading-overview';
import { ratingsFixtures } from '../src/kernel/fake/ratings';
import { suppliedRatingSources } from '../src/features/pages/subject-ratings';
import {
  RatingControlContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from '../src/features/pages/subject-ratings-view';

mock.module('cloudflare:workers', () => ({ env: {} }));

function subjectPageFetch<T extends object>(recording: T): typeof fetch {
  const fallback = createRecordedKernelFetch({ 'subject-page': recording as never });
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.method === 'POST' && new URL(request.url).pathname === '/v1/pages:read') {
      const { status: rawStatus, ...body } = recording as T & { status?: unknown };
      const status = typeof rawStatus === 'number' ? rawStatus : 200;
      return Response.json(body, { status });
    }
    return fallback(request);
  }) as typeof fetch;
}

const [
  { loadSubjectPage, SubjectPage: SubjectPageContent, subjectBody, pageContext },
  { loadViewPages, SubjectFrame, subjectFrame, SubjectViewPage: SubjectViewPageContent },
  { SubjectHeaderActions },
  { SubjectLibrarySlot },
  { ScreenProfileReader },
] = await Promise.all([
  import('../src/features/pages/subject'),
  import('../src/features/pages/subject-frame'),
  import('../src/features/pages/subject-reactions-view'),
  import('../src/library/subject-slot-view'),
  import('../src/features/catalogue/screen-profile-reader'),
]);
const { withPageVisitHost } = await import('./helpers/subject-render');
const SubjectPage = withPageVisitHost(SubjectPageContent);
const SubjectViewPage = withPageVisitHost(SubjectViewPageContent);

test('screen overview uses its released reader label and description instead of a schema identifier or editorial prompt', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const loaded = await fixture.transport.load();
  if (!loaded.ok || !loaded.public) throw new Error('Expected the admitted anime Subject');
  const type = loaded.release.types['schema:TVSeries']!;
  const label = type.labels.en!;
  const description = type.descriptions!.en!;
  const html = renderToStaticMarkup(
    <ScreenReadingBoundary>
      <ScreenProfileReader locale="en" release={loaded.release} public={loaded.public} />
    </ScreenReadingBoundary>,
  );
  expect(html).toContain(`<span lang="en">${label[0]!.toLocaleUpperCase('en')}${label.slice(1)}</span>`);
  expect(html).toContain(`lang="en">${description}</p>`);
  expect(html.replace(/<[^>]+>/g, '')).not.toContain('schema:TVSeries');
  expect(html).not.toContain(m.screen_intro());
});

test('The default Subject reader does not describe admitted incoming editions as title-only and reports temporary dependency failure honestly with safe read recovery', async () => {
  // The recorded native default composition, with the same owner leaves as the ordinary route.
  const recorded = await loadSubjectPage(
    createKernelClient('https://kernel.invalid', {
      fetch: subjectPageFetch(recordedPage),
    }),
    recordedPage.subject,
  );
  if (recorded.kind !== 'page') throw new Error('Expected the recorded subject page.');
  const sourcePlan = planReads(
    platformRegistry,
    recorded.page.document as CompositionDocument,
    pageContext(recorded.page),
  );
  const subjectKeys = Object.entries(sourcePlan.reads)
    .filter(([, read]) => read.kind === 'subject' && read.id === recorded.page.subject)
    .map(([key]) => key);
  if (subjectKeys.length === 0) throw new Error('Expected the composition Subject read.');
  for (const key of subjectKeys) recorded.page.reads[key] = { status: 200, body: structuredClone(recordedSubject) };
  const labels = viewTabLabels();
  const messages = subjectPageMessages();
  const client = createKernelClient('https://kernel.invalid', { fetch: createRecordedKernelFetch() });
  let content: ReactNode = (
    <SubjectPage
      page={recorded.page}
      view="overview"
      locale="en"
      messages={messages}
      tabs={subjectTabs(recorded.page)}
      tabLabels={labels}
      renderJsonLd={false}
      actions={({ id, type }) => (
        <SubjectHeaderActions
          id={id}
          reactions={null}
          signedIn={false}
          returnTo={subjectHref({ id, label: 'The Little Prince' }, 'en').href}
          verification={{ sitekey: '', scriptUrl: '' }}
        >
          <SubjectLibrarySlot
            subject={{ id, type, label: 'The Little Prince' }}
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
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const exposure = await client.platform.exposure.get();
  queryClient.setQueryData(['exposure', 'anonymous'], [...(exposure.data?.admitted ?? []), 'personal_library']);
  const router = createRouter({
    routeTree: createRootRoute({ component: () => content }),
    history: createMemoryHistory({ initialEntries: ['/en/subjects'] }),
  });
  await router.load();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  expect(html.match(/data-slot="subject-header"/g)).toHaveLength(1);
  expect(html.indexOf('data-slot="subject-header"')).toBeLessThan(html.indexOf('data-slot="view-tabs"'));
  expect(html).toMatch(/<h1[^>]*font-sans[^>]*>The Little Prince<\/h1>/);
  expect(html).toMatch(/data-slot="subject-primary-actions"[^>]*class="[^"]*col-span-full[^">]*flex-col/);
  expect(html.indexOf('data-slot="subject-primary-actions"')).toBeGreaterThan(html.indexOf('<h1'));
  expect(html).toContain('data-slot="subject-library-actions"');
  expect(html).toContain('data-slot="subject-header-actions"');
  for (const slot of ['subject-library-actions', 'subject-header-actions']) {
    const classes = html.match(new RegExp(`class="([^"]+)" data-slot="${slot}"`))?.[1];
    expect(classes).toContain('w-full flex-wrap');
    expect(classes).toContain('[&amp;_button]:whitespace-normal');
    expect(classes).toContain('[&amp;_a]:whitespace-normal');
    expect(classes).not.toMatch(/sm:(?:flex-nowrap|col-start|row-start)/);
  }
  expect(html.indexOf('data-slot="subject-library-actions"')).toBeLessThan(
    html.indexOf('data-slot="subject-header-actions"'),
  );
  expect(html).not.toContain('data-library-sign-in');
  expect(html).toContain('id="summary"');
  expect(html).toContain('id="subject-sources"');
  expect(html).toContain('overflow-x-auto');
  expect(html).toContain('flex-nowrap');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).not.toContain('role="tab"');

  // Keep the actual default document and admitted native editions; only the subject's own facts are empty.
  const ownEmpty = structuredClone(recordedPage) as unknown as SubjectPageData & { status: number };
  const own = subjectBody(ownEmpty);
  if (!own) throw new Error('Expected the recorded native subject read.');
  own.subject.statements = {};
  own.subject.descriptions = {};
  own.subject.relationCounts = Object.fromEntries(Object.keys(own.subject.relationCounts).map((key) => [key, 0]));
  const plan = planReads(platformRegistry, ownEmpty.document as CompositionDocument, pageContext(ownEmpty));
  const editionKey = Object.entries(plan.reads).find(
    ([, read]) => read.kind === 'links' && read.property === 'schema:exampleOfWork',
  )?.[0];
  if (!editionKey) throw new Error('Expected the default composition editions read.');
  const sources = suppliedRatingSources(ratingsFixtures['subject-ratings-global'].preview);
  const renderPage = (page: SubjectPageData, rating?: typeof sources) => {
    content = (
      <SubjectPage
        page={page}
        view="overview"
        locale="en"
        messages={messages}
        tabs={subjectTabs(page)}
        tabLabels={labels}
        invitation={m.subject_empty()}
        renderJsonLd={false}
      />
    );
    if (rating) {
      const control = {
        subjectId: subjectBody(page)!.subject.id,
        locale: 'en',
        returnTo: '/en/subjects',
        session: 'signed-out',
        own: undefined,
      } as const;
      content = (
        <RatingsPreviewContext.Provider value={rating}>
          <RatingsRecoveryContext.Provider value={() => {}}>
            <RatingControlContext.Provider value={control}>{content}</RatingControlContext.Provider>
          </RatingsRecoveryContext.Provider>
        </RatingsPreviewContext.Provider>
      );
    }
    return renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  };
  // Exercise the ordinary consumers with ready, unavailable and failed public sources; private admission stays independent.
  for (const domain of ['book', 'game', 'anime'] as const) {
    const fixture = readingOverviewExample(domain);
    for (const state of ['ready', 'failed', 'unavailable', 'missing'] as const) {
      const rating: typeof sources | undefined =
        state === 'missing' ? undefined : { ...sources, figure: state === 'ready' ? sources.figure : { kind: state } };
      const reading = renderPage(fixture.page, rating);
      expect(reading).toContain('data-slot="subject-summary"');
      expect(reading.match(/data-slot="rating-control-reserved"/g) ?? []).toHaveLength(state === 'missing' ? 0 : 1);
      expect(reading.match(/data-slot="work-ratings"/g) ?? []).toHaveLength(state === 'missing' ? 0 : 1);
      if (state === 'missing') continue;
      const ratingStart = reading.indexOf('data-slot="work-ratings"');
      expect(ratingStart).toBeGreaterThan(
        reading.indexOf('</section>', reading.indexOf('data-slot="subject-summary"')),
      );
      const facts = reading.indexOf(
        `data-slot="${domain === 'book' ? 'subject-summary' : domain === 'game' ? 'game-reader' : 'screen-profile-reader'}"`,
      );
      expect(facts).toBeGreaterThan(-1);
      expect(ratingStart).toBeGreaterThan(reading.indexOf('</section>', facts));
      expect(reading.indexOf('data-slot="review-list"')).toBeGreaterThan(ratingStart);
      if (state !== 'ready') {
        expect(reading).toContain(`data-source="figure" data-state="${state}"`);
        expect(reading).toContain('data-source="question" data-state="ready"');
        expect(reading).toContain(m.subject_section_retry());
        expect(reading).not.toContain('data-slot="public-rating-figure"');
      }
    }
    const unknownQuestion = renderPage(fixture.page, { ...sources, question: { kind: 'unavailable' } });
    expect(unknownQuestion).toContain('data-source="question" data-state="unavailable"');
    expect(unknownQuestion).toContain('data-slot="public-rating-figure"');
    expect(unknownQuestion).not.toContain('data-slot="rating-control-reserved"');
  }
  const renderLoaded = async (recording: typeof ownEmpty) => {
    const loaded = await loadSubjectPage(
      createKernelClient('https://kernel.invalid', {
        fetch: subjectPageFetch(recording),
      }),
      recordedPage.subject,
    );
    if (loaded.kind !== 'page') throw new Error('Expected a loaded subject page.');
    return renderPage(loaded.page);
  };
  const incoming = await renderLoaded(ownEmpty);
  const editionsHref = `${subjectHref({ id: recordedPage.subject, label: 'The Little Prince' }, 'en').href}/editions`;
  const editionsTab = `href="${editionsHref}">Editions<span data-slot="count"`;
  expect(incoming).toContain(editionsTab);
  expect(incoming).not.toContain('data-slot="invitation"');
  expect(incoming).not.toContain(m.subject_empty());
  expect(incoming).toContain('data-slot="subject-contribute"');

  const empty = structuredClone(ownEmpty);
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'links') {
      empty.reads[key] = { status: 200, body: { links: [], count: { value: 0, exact: true }, next: null } };
    } else if (read.kind === 'relations') {
      empty.reads[key] = { status: 200, body: { relations: [], count: { value: 0, exact: true }, next: null } };
    }
  }
  const invitation = await renderLoaded(empty);
  expect(invitation).toContain('data-slot="invitation"');
  expect(invitation).toContain(m.subject_empty());
  expect(invitation).toContain('data-slot="subject-contribute"');
  const described = structuredClone(empty);
  subjectBody(described)!.subject.descriptions = { en: 'A catalogue description' };
  expect(await renderLoaded(described)).not.toContain('data-slot="invitation"');
  const counted = structuredClone(empty);
  subjectBody(counted)!.subject.relationCounts = { 'schema:author': 1 };
  expect(await renderLoaded(counted)).not.toContain('data-slot="invitation"');

  // None of these admitted/unknown results certifies that the subject has no relations.
  for (const result of [
    undefined,
    { status: 204, body: null },
    { status: 503, body: { code: 'dependency_unavailable' } },
    { status: 200, body: { count: { value: 0, exact: true }, next: null } },
    { status: 200, body: { links: [], next: null } },
    { status: 200, body: { links: [], count: { value: 0, exact: false }, next: null } },
    { status: 200, body: { links: [], count: { value: 0, exact: true }, next: 'continue' } },
    { status: 200, body: { links: [{ subject: 'withheld', summary: null }], next: null } },
  ]) {
    const unknown = structuredClone(empty);
    if (result) unknown.reads[editionKey] = result;
    else delete unknown.reads[editionKey];
    const uncertain = await renderLoaded(unknown);
    expect(uncertain).not.toContain('data-slot="invitation"');
    expect(uncertain).toContain('data-slot="subject-contribute"');
    expect(uncertain).not.toContain('withheld');
  }

  // A dependency failure retries the same ordinary read, with no command or privileged fallback.
  const recordedFetch = subjectPageFetch(ownEmpty);
  const requests: Request[] = [];
  const recoveryClient = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      return requests.length === 1
        ? Response.json({ code: 'dependency_unavailable' }, { status: 503 })
        : recordedFetch(request);
    }) as typeof fetch,
  });
  const retryRead = () => loadSubjectPage(recoveryClient, recordedPage.subject);
  let readError: unknown;
  try {
    await retryRead();
  } catch (error) {
    readError = error;
  }
  expect(readError).toBeInstanceOf(Error);
  expect((readError as Error).message).toBe('dependency_unavailable');
  const entry = `${subjectHref({ id: recordedPage.subject, label: 'The Little Prince' }, 'en').href}?cursor=old&node=editions&context=notes#selection`;
  const errorRouter = createRouter({
    routeTree: createRootRoute({
      component: () => <SubjectViewError error={readError as Error} reset={() => void retryRead()} />,
    }),
    history: createMemoryHistory({ initialEntries: [entry] }),
  });
  await errorRouter.load();
  const unavailable = renderToStaticMarkup(<RouterProvider router={errorRouter} />);
  expect(unavailable).toContain(m.subject_view_unavailable());
  expect(unavailable).not.toContain(m.subject_view_changed());
  expect(unavailable).not.toContain('dependency_unavailable');
  expect(unavailable).toContain(m.subject_view_retry());
  expect(unavailable).toContain(m.subject_view_restart());
  const restart = unavailable.match(/<a\b[^>]*href="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  expect(restart).toBe(entry.replace('cursor=old&', ''));
  expect(errorRouter.state.location.href).toBe(entry);
  const recovered = await retryRead();
  if (recovered.kind !== 'page') throw new Error('Expected the recovered native page.');
  expect(subjectBody(recovered.page)?.subject.id).toBe(recordedPage.subject);
  const recoveredHtml = renderPage(recovered.page);
  expect(recoveredHtml).toContain(editionsTab);
  expect(recoveredHtml).not.toContain('data-slot="invitation"');
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/v1/pages:read');
    expect(request.headers.has('authorization')).toBe(false);
  }
  expect(await requests[1]!.json()).toEqual(await requests[0]!.json());

  // The existing large-data fake fixture uses the same default template and real URL continuation.
  const preview = await loadSubjectPage(client, continuationSubject.id);
  if (preview.kind !== 'page') throw new Error('Expected the large-data fixture page.');
  content = (
    <SubjectPage
      page={preview.page}
      locale="en"
      messages={messages}
      tabs={subjectTabs(preview.page)}
      tabLabels={labels}
      renderJsonLd={false}
    />
  );
  const bounded = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  expect(bounded).not.toContain('First edition 12');
  expect(bounded).not.toContain('First edition 13');
  expect(bounded).toContain(`${subjectHref(continuationSubject, 'en').href}/editions`);
  const full = await loadViewPages(client, continuationSubject.id, 'editions');
  if (full.kind !== 'page') throw new Error('Expected the complete editions view.');
  const fullPlan = planReads(platformRegistry, full.page.document as CompositionDocument, pageContext(full.page));
  const fullKey = fullPlan.nodes.editions;
  const frame = subjectFrame(full.overview, 'en');
  if (!frame) throw new Error('Expected the subject identity from the existing overview read.');
  content = (
    <SubjectViewPage
      page={full.page}
      locale="en"
      messages={messages}
      view="editions"
      label={labels.names.editions}
      nextHref={`${subjectHref(continuationSubject, 'en').href}/editions?cursor=${full.next}`}
      frame={
        <SubjectFrame
          frame={frame}
          locale="en"
          unlabelled={messages.unlabelled}
          tabs={subjectTabs(full.overview)}
          tabLabels={labels}
          view="editions"
        />
      }
      renderJsonLd={false}
    />
  );
  const complete = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  expect(complete.match(/data-slot="subject-header"/g)).toHaveLength(1);
  expect(complete.match(/<h[12][^>]*>Editions<\/h[12]>/g)).toHaveLength(1);
  expect(complete).toContain('First edition 12');
  expect(complete).not.toContain('First edition 13');
  expect(complete.match(/data-slot="continue-group"/g)).toHaveLength(1);
  expect(complete).toContain('cursor=continuation-next');
  expect(complete).not.toContain('data-slot="next-page"');
  expect(complete).toMatch(/aria-current="page"[^>]*href="[^"]*\/editions"/);
  queryClient.clear();
});
