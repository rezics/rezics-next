import { editionCreateSearch } from '../../../content-editions/edition-create';
import { EditionCreateRoute } from '../../../content-editions/edition-create-route';
import { publicationFixture, fixedText, identity } from './edition-publication-fixtures';
import { useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type { EditionMetadata } from '../../../content-editions/edition-api';
import {
  creatorEditionsRouteSearch,
  loadCreatorEditions,
  type CreatorEditionsPage,
} from '../../../content-editions/creator-editions';
import { CreatorEditionsView } from '../../../content-editions/creator-editions-view';
import { CreatorEditionsRoute } from '../../../content-editions/creator-editions-route';
import { requireSignedIn } from '../../../session/guard';
import { AppShell } from '../../../shell/shell';
import { deLocalizeUrl, localizeUrl } from '../../../paraglide/runtime.js';
import { setStoryRequestContext } from '../../../../.storybook/react-start';

/** Constructed closed producer DTOs for interface review; these are not native execution evidence. */
export const creatorEditionFixture: EditionMetadata = {
  editionId: '0192f3a0-6c1e-7b2a-9d4e-000000000080',
  editionRevision: '1',
  state: 'draft',
  targetSubjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000020',
  creatorAccountId: '0192f3a0-6c1e-7b2a-9d4e-000000000090',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
  sha256: 'a'.repeat(64),
  licence: 'CC-BY-SA-4.0',
  identity: {
    subject: {
      id: '0192f3a0-6c1e-7b2a-9d4e-000000000020',
      kind: 'available',
      label: { value: '夜の航路', language: 'ja' },
    },
    revisionCreatedAt: '2026-10-31T12:00:00.000Z',
  },
};
export const publishedTitle =
  'Night Train — field notes from the last winter service between the coast and the highlands';
export const publishedEditionFixture: EditionMetadata = {
  ...creatorEditionFixture,
  editionId: '0192f3a0-6c1e-7b2a-9d4e-000000000081',
  editionRevision: '2',
  state: 'published',
  targetSubjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  sha256: 'b'.repeat(64),
  identity: {
    subject: {
      id: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
      kind: 'available',
      label: { value: publishedTitle, language: 'en' },
    },
    revisionCreatedAt: '2026-10-23T17:05:00.000Z',
  },
};
export const withdrawnEditionFixture: EditionMetadata = {
  ...creatorEditionFixture,
  editionId: '0192f3a0-6c1e-7b2a-9d4e-000000000082',
  editionRevision: '3',
  state: 'withdrawn',
  identity: {
    subject: { id: creatorEditionFixture.targetSubjectId, kind: 'withheld', label: null },
    revisionCreatedAt: null,
  },
};
export type CreatorEditionsExampleState =
  | 'editions'
  | 'sparse'
  | 'no-posts'
  | 'empty'
  | 'denied'
  | 'unavailable'
  | 'loading'
  | 'sign-in';
export function creatorEditionsFixture(state: CreatorEditionsExampleState): CreatorEditionsPage {
  if (state === 'editions')
    return {
      kind: 'ready',
      editions: [creatorEditionFixture, publishedEditionFixture, withdrawnEditionFixture],
      next: 'constructed-next-page',
    };
  if (state === 'sparse') return { kind: 'ready', editions: [], next: 'constructed-next-page' };
  if (state === 'empty' || state === 'no-posts') return { kind: 'ready', editions: [], next: null };
  return { kind: state };
}

export function CreatorEditionsExample({
  state = 'editions',
  shell = false,
}: {
  state?: CreatorEditionsExampleState;
  shell?: boolean;
}) {
  const page = creatorEditionsFixture(state);
  const cursor = state === 'sparse' ? 'constructed-current-page' : undefined;
  const url = localizeUrl(new URL(`/editions${cursor ? `?cursor=${cursor}` : ''}`, 'https://site.example'));
  const entry = url.pathname + url.search;
  setStoryRequestContext({ visitor: state === 'sign-in' ? 'Signed Out' : 'Signed In', url: entry });
  const { router, queryClient } = useMemo(() => {
    const queryClient = new QueryClient();
    const root = createRootRouteWithContext<{ queryClient: QueryClient; credentialMode: 'session' }>()({
      component: () => (
        <AppShell>
          <Outlet />
        </AppShell>
      ),
    });
    let fixture: ReturnType<typeof publicationFixture> | undefined;
    let loaded: Awaited<ReturnType<typeof publicationFixture>>;
    const create = createRoute({
      getParentRoute: () => root,
      path: '/editions/new',
      beforeLoad: requireSignedIn,
      validateSearch: editionCreateSearch,
      loader: async ({ deps }) => {
        loaded = await (fixture ??= publicationFixture(state === 'editions' ? 'resumed-draft' : 'browse'));
        return deps.editionId ? loaded.api.resume(deps.editionId) : undefined;
      },
      loaderDeps: ({ search }) => search,
      component: () => {
        const { api } = loaded;
        return (
          <EditionCreateRoute
            api={api}
            candidates={async ({ kind }) => ({
              next: null,
              entries:
                kind === 'review' && state !== 'no-posts'
                  ? [
                      { ...identity, title: '夜の航路', date: '2026-10-31T12:00:00Z', excerpt: fixedText },
                      ...(state === 'empty'
                        ? [
                            {
                              title: publishedTitle,
                              postId: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
                              revisionId: publishedEditionFixture.revisionId,
                              date: '2026-10-23T17:05:00Z',
                              excerpt:
                                'Even after the changes to the timetable, the mail train kept its long stop at the frozen lake.',
                            },
                          ]
                        : []),
                    ]
                  : [],
            })}
          />
        );
      },
    });
    const route = createRoute({
      getParentRoute: () => root,
      path: '/editions/',
      validateSearch: creatorEditionsRouteSearch,
      loaderDeps: ({ search }) => search,
      loader: async ({ deps }) => {
        const saved = (await fixture)?.currentEdition();
        const current = state === 'sparse' && !deps.cursor ? creatorEditionsFixture('editions') : page;
        const editions = current.kind === 'ready' ? current.editions : [];
        const last = deps.cursor === 'constructed-next-page';
        return page.kind === 'ready'
          ? loadCreatorEditions(
              {
                get: async () => ({
                  status: 200,
                  data: {
                    editions: last
                      ? []
                      : saved
                        ? [saved, ...editions.filter((e) => e.editionId !== saved.editionId)]
                        : editions,
                    next: last ? null : page.next,
                  },
                }),
              },
              creatorEditionFixture.creatorAccountId,
              'Bearer constructed-story-creator',
              deps.cursor ? { cursor: deps.cursor } : {},
            )
          : page;
      },
      component: CreatorEditionsRoute,
    });
    const router = createRouter({
      routeTree: root.addChildren([route, create]),
      history: createMemoryHistory({ initialEntries: [entry] }),
      context: { queryClient, credentialMode: 'session' },
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    return { router, queryClient };
  }, [entry, state]);
  return shell ? (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  ) : (
    <div className="p-4 sm:p-8">
      <CreatorEditionsView page={page} {...(cursor ? { cursor } : {})} />
    </div>
  );
}
