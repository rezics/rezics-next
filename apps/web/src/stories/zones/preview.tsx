import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { expect, within } from 'storybook/test';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../paraglide/runtime.js';
import { ApplicationShell } from '../../routes/__root';
import { AnonymousSessionContext, exposureQuery } from '../../session/query';
import { NotFoundPage } from '../../shell/shell';
import { SampleFrame, sampleVisit } from '../../zones/previews/sample-page';
import { findZonePreview, zonePreviews } from '../../zones/previews/preview-zones';
import { bindPreviewNavigation } from '../preview-navigation';

function PreviewPage() {
  const { zone: slug, _splat: path = '' } = previewRoute.useParams();
  const { publicHref, searchStr, hash } = useLocation();
  const zone = findZonePreview(slug);
  const page = zone?.pages.get(path);
  if (!zone || !page) throw notFound();
  return (
    <div data-sample-location={publicHref}>
      <SampleFrame
        key={slug + '/' + path}
        zone={zone}
        page={page}
        visit={sampleVisit(getLocale(), zone, path, searchStr, hash)}
      />
    </div>
  );
}

const previewRoot = createRootRoute({
  component: () => (
    <ApplicationShell>
      <Outlet />
    </ApplicationShell>
  ),
});
const previewRoute = createRoute({
  getParentRoute: () => previewRoot,
  path: '/zones/preview/$zone/$',
  component: PreviewPage,
  notFoundComponent: NotFoundPage,
});
const routeTree = previewRoot.addChildren([previewRoute]);

export function ZonePreview({
  kind,
  path = '',
  search = '',
}: {
  kind: keyof typeof zonePreviews;
  path?: string;
  search?: string;
}) {
  const locale = getLocale();
  const entry = sampleVisit(locale, zonePreviews[kind], '', '').href(path, new URLSearchParams(search));
  return <PreviewRouter key={entry} entry={entry} />;
}

function PreviewRouter({ entry }: { entry: string }) {
  const [{ client, router }] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(exposureQuery.queryKey, []);
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [entry] }),
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    return { client, router };
  });

  useEffect(() => {
    const unbind = bindPreviewNavigation({
      router,
      document,
      deLocalizeUrl,
      onLocation: () => undefined,
      onLimitation: () => undefined,
    });
    return () => {
      unbind();
      client.clear();
    };
  }, [client, router]);

  return (
    <QueryClientProvider client={client}>
      <AnonymousSessionContext value={true}>
        <RouterProvider router={router} />
      </AnonymousSessionContext>
    </QueryClientProvider>
  );
}

export function zonePreviewState(path: string, heading: string, search = '', text?: string) {
  return {
    args: { path, search },
    play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const content = within(await canvas.findByRole('main'));
      await expect(await content.findByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
      if (text) await expect(await content.findByText(text, { exact: true })).toBeVisible();
    },
  };
}
