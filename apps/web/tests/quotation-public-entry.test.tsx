import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { SubjectFrameData } from '../src/features/pages/subject-frame';
import recording from '../src/kernel/recorded/subject-page.json';
import { renderToStaticMarkup } from 'react-dom/server';
import * as start from '../.storybook/react-start';

const work = '00000000-0000-4000-8000-000000000931';
const other = '00000000-0000-4000-8000-000000000932';
const contextA = '00000000-0000-4000-8000-000000000933';
const contextB = '00000000-0000-4000-8000-000000000934';
const nativeReads: { data: { context?: string } }[] = [];

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/features/catalogue/quotation/actions', () => ({
  readSubjectQuotations: async ({ data }: { data: { context?: string } }) => {
    nativeReads.push({ data });
    return { ok: false as const, reason: 'unavailable' as const };
  },
}));

const { Window } = await import('happy-dom');
const window = new Window({ url: `https://site.invalid/en/subjects/${work}/the-harbor` });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  matchMedia: window.matchMedia.bind(window),
  scrollTo: window.scrollTo.bind(window),
});

const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const { candidateContext } = await import('../src/subject/candidates');
const { sessionQuery } = await import('../src/session/query');
const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
const { SubjectFrame, subjectFrame } = await import('../src/features/pages/subject-frame');
const { SubjectExploreSlot } = await import('../src/features/pages/subject-slots');
const { viewTabLabels } = await import('../src/features/pages/route-support');
const { catalogueEntries } = await import('../src/features/catalogue/catalogue-entry');
const { Route: QuotationsRoute } = await import('../src/routes/subjects/$id_.$slug_.quotations');

afterAll(async () => {
  await window.happyDOM.abort();
  restoreDomGlobals();
});

function renderSlot(
  client: QueryClient,
  props: { subjectType?: string; context?: string; realm?: string; returnTo?: string; label?: string },
) {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SubjectExploreSlot
        subjectId={work}
        subjectType={props.subjectType ?? 'schema:Book'}
        label={props.label ?? 'The Harbor'}
        locale="en"
        {...(props.context === undefined ? {} : { context: props.context })}
        {...(props.realm === undefined ? {} : { realm: props.realm })}
        {...(props.returnTo === undefined ? {} : { returnTo: props.returnTo })}
      />
    </QueryClientProvider>,
  );
  return host;
}

function link(host: HTMLElement, name: string): HTMLAnchorElement | undefined {
  return [...host.querySelectorAll('a')].find((item) => item.textContent?.trim() === name);
}

test('SubjectFrame carries its observed Context through the installed quotation route and keeps unsupported entry choices explicit', async () => {
  setLocale('en', { reload: false });
  nativeReads.length = 0;
  const origin = `/en/subjects/${work}/the-harbor/relations?context=${contextB}`;
  const direct = `/en/subjects/${work}/the-harbor/relations?node=adaptations#adaptations`;
  const rootRoute = createRootRoute({
    component: () => (
      <PageVisitBinding>
        <Outlet />
      </PageVisitBinding>
    ),
  });
  const book = { id: work, type: 'schema:Book', title: { text: 'The Harbor' }, summary: null };
  const subject = (
    view: 'overview' | 'relations' | 'details',
    frame: SubjectFrameData,
    context?: string,
    returnTo?: string,
  ) => (
    <SubjectFrame
      frame={frame}
      context={context}
      returnTo={returnTo}
      locale="en"
      unlabelled="Unlabelled subject"
      tabs={[]}
      tabLabels={viewTabLabels()}
      view={view}
    />
  );
  const sourceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/subjects/$id/$slug',
    component: () => subject('overview', { ...book, context: contextA }, contextB, origin),
  });
  const relationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/subjects/$id/$slug/relations',
    component: () => subject('relations', { ...book, context: candidateContext }),
  });
  const release = '00000000-0000-4000-8000-000000000935';
  const detailsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/subjects/$id/$slug/details',
    component: () => {
      const { id } = detailsRoute.useParams();
      const type = 'rezics:AIModelRelease';
      const digest = id === release ? bundledDigest : `sha256:${'0'.repeat(64)}`;
      const model = {
        id, type, context: candidateContext, release: bundledDigest, labels: { en: 'Drift' }, statements: {},
      };
      const frame = subjectFrame(
        {
          subject: id,
          profile: recording.profile,
          template: { scope: 'generic', key: null },
          document: recording.document,
          catalogue: { state: 'released', type, digest, definitions: bundledRelease },
          reads: { r0: { status: 200, body: { subject: model, related: {} } } },
        },
        'en',
      );
      return subject('details', frame!);
    },
  });
  QuotationsRoute.update({
    id: '/subjects/$id_/$slug_/quotations',
    path: '/en/subjects/$id/$slug/quotations',
    getParentRoute: () => rootRoute,
  } as never);
  const router = createRouter({
    routeTree: rootRoute.addChildren([sourceRoute, relationsRoute, detailsRoute, QuotationsRoute]),
    history: createMemoryHistory({ initialEntries: [`/en/subjects/${work}/the-harbor`] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', csrfToken: null });
  const slot = renderSlot.bind(null, client);
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      await router.load();
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
    });
    const entry = link(host, m.quotation_title());
    expect(entry).toBeTruthy();
    const entryAddress = new URL(entry!.href);
    expect(entryAddress.pathname).toBe(`/en/subjects/${work}/the-harbor/quotations`);
    expect(entryAddress.searchParams.get('context')).toBe(contextB);
    expect(entryAddress.searchParams.get('returnTo')).toBe(origin);
    expect(entryAddress.searchParams.has('quote')).toBe(false);
    await act(async () => {
      await router.navigate({ href: entry!.getAttribute('href')! } as never);
    });
    await act(async () => {});
    expect(nativeReads.at(-1)?.data.context).toBe(contextB);
    expect(link(host, m.quotation_return())?.getAttribute('href')).toBe(origin);

    await act(async () => {
      await router.navigate({ href: `${entryAddress.pathname}?context=${candidateContext}` } as never);
    });
    await act(async () => {});
    expect(nativeReads.at(-1)?.data.context).toBe(candidateContext);
    await act(async () => {
      await router.navigate({ href: entryAddress.pathname } as never);
    });
    await act(async () => {});
    expect(nativeReads.at(-1)?.data.context).toBe(candidateContext);

    await act(async () => {
      await router.navigate({ href: direct } as never);
    });
    const beforeEntry = nativeReads.length;
    const relations = link(host, m.quotation_title())!;
    expect(new URL(relations.href).searchParams.get('returnTo')).toBe(direct);
    await act(async () => {
      await router.navigate({ href: relations.getAttribute('href')! } as never);
    });
    await act(async () => {});
    expect(nativeReads.length).toBeGreaterThan(beforeEntry);
    expect(nativeReads.at(-1)?.data).toMatchObject({ context: candidateContext, expectedReader: null });
    expect(link(host, m.quotation_return())?.getAttribute('href')).toBe(direct);

    // The released schema:about targets include works outside the CreativeWork hierarchy.
    const beforeDetails = nativeReads.length;
    for (const id of [release, other]) {
      const href = `/en/subjects/${id}/drift/details`;
      await act(async () => {
        await router.navigate({ href } as never);
      });
      expect(link(host, 'Drift')?.pathname).toBe(`/en/subjects/${id}/drift`);
      const model = link(host, m.quotation_title());
      if (id === release) expect(new URL(model!.href).searchParams.get('returnTo')).toBe(href);
      else expect(model).toBeUndefined();
    }
    expect(nativeReads).toHaveLength(beforeDetails);

    const global = new URL(
      link(slot({ context: candidateContext }), m.quotation_title())!.href,
      window.location.origin,
    );
    expect(global.searchParams.get('context')).toBe(candidateContext);
    const legacy = new URL(link(slot({}), m.quotation_title())!.href, window.location.origin);
    expect(legacy.searchParams.has('context')).toBe(false);

    const malformed = slot({ context: 'not-a-context' });
    expect(malformed.querySelector('[role="status"]')?.textContent).toBe(m.quotation_entry_context_unsupported());
    expect(link(malformed, m.quotation_title())).toBeUndefined();
    expect(new URL(link(malformed, m.quotation_entry_general())!.href, window.location.origin).search).toBe('');

    const realm = slot({ context: contextB, realm: other });
    expect(realm.querySelector('[role="status"]')?.textContent).toBe(m.quotation_entry_realm_unsupported());
    expect(link(realm, m.quotation_title())).toBeUndefined();
    expect(new URL(link(realm, m.quotation_entry_general())!.href, window.location.origin).search).toBe('');

    const validOrigin = slot({ context: contextB, returnTo: origin });
    expect(
      new URL(link(validOrigin, m.quotation_title())!.href, window.location.origin).searchParams.get('returnTo'),
    ).toBe(origin);
    const conflictingOrigin = slot({ context: contextB, returnTo: `${origin.split('?')[0]}?context=${contextA}` });
    expect(conflictingOrigin.querySelector('[role="status"]')?.textContent).toBe(
      m.quotation_entry_origin_unsupported(),
    );
    expect(link(conflictingOrigin, m.quotation_title())).toBeUndefined();
    const wrongOrigin = slot({ returnTo: `/en/subjects/${other}/other/relations` });
    expect(wrongOrigin.querySelector('[role="status"]')?.textContent).toBe(m.quotation_entry_origin_unsupported());
    expect(link(wrongOrigin, m.quotation_title())).toBeUndefined();

    const concept = slot({ subjectType: 'skos:Concept' });
    expect(link(concept, m.graph_explore_title())).toBeTruthy();
    expect(link(concept, m.concept_explore_title())).toBeTruthy();
    expect(link(concept, m.quotation_title())).toBeUndefined();
    const music = slot({ subjectType: 'schema:Place' });
    expect(link(music, m.music_context_title())).toBeTruthy();
    expect(link(music, m.quotation_title())).toBeTruthy();
    expect(link(slot({ subjectType: 'schema:Quotation' }), m.quotation_title())).toBeTruthy();
    expect(link(slot({ subjectType: 'wd:Q95074' }), m.quotation_title())).toBeTruthy();

    const oversized = catalogueEntries.quotations({
      id: work,
      label: 'The Harbor',
      locale: 'en',
      returnTo: `/en/subjects/${work}/the-harbor/relations?note=${'漢'.repeat(400)}`,
    });
    expect('unsupported' in oversized ? oversized.unsupported : undefined).toBe('address');
    expect('generalHref' in oversized ? oversized.generalHref : undefined).toBeTruthy();
    const oversizedOrigin = catalogueEntries.quotations({
      id: work,
      label: 'The Harbor',
      locale: 'en',
      returnTo: `/en/subjects/${work}/the-harbor/relations?note=${'漢'.repeat(700)}`,
    });
    expect('unsupported' in oversizedOrigin ? oversizedOrigin.unsupported : undefined).toBe('origin');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
