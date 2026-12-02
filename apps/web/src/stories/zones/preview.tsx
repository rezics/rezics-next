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
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../paraglide/runtime.js';
import { ApplicationShell } from '../../routes/__root';
import { AnonymousSessionContext, exposureQuery } from '../../session/query';
import { NotFoundPage } from '../../shell/shell';
import { SampleFrame, sampleVisit, type SampleZone } from '../../zones/previews/sample-page';
import { findZonePreview, zonePreviews } from '../../zones/previews/preview-zones';
import { bindPreviewNavigation } from '../preview-navigation';

const ZonePreviewContext = createContext<{ zone: SampleZone; toolbar?: ReactNode } | null>(null);

function PreviewPage() {
  const { zone: slug, _splat: path = '' } = previewRoute.useParams();
  const { publicHref, searchStr, hash } = useLocation();
  const preview = useContext(ZonePreviewContext);
  const zone = preview?.zone.slug === slug ? preview.zone : findZonePreview(slug);
  const page = zone?.pages.get(path);
  if (!zone || !page) throw notFound();
  return (
    <div data-sample-location={publicHref}>
      {preview?.toolbar}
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
  preview = zonePreviews[kind],
  toolbar,
}: {
  kind: keyof typeof zonePreviews;
  path?: string;
  search?: string;
  preview?: SampleZone;
  toolbar?: ReactNode;
}) {
  const locale = getLocale();
  const entry = sampleVisit(locale, preview, '', '').href(path, new URLSearchParams(search));
  return <PreviewRouter key={entry} entry={entry} preview={preview} toolbar={toolbar} />;
}

function PreviewRouter({ entry, preview, toolbar }: { entry: string; preview: SampleZone; toolbar?: ReactNode }) {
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
        <ZonePreviewContext value={{ zone: preview, toolbar }}>
          <RouterProvider router={router} />
        </ZonePreviewContext>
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
      await expect(await content.findByRole('heading', { level: 1, name: heading })).toBeVisible();
      if (text) await expect(await content.findByText(text, { exact: true })).toBeVisible();
    },
  };
}

export function discoveryHomePlay(heading: string, spotlight: string, collection: string) {
  return async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const rankList = within(main.getByRole('tablist', { name: 'Discover' }));
    const rankTabs = rankList.getAllByRole('tab');
    const selections = new Set<string>();
    expect(rankTabs.map((tab) => tab.textContent)).toEqual(['Trending', 'Popular', 'New', 'Updated']);
    for (const tab of rankTabs) {
      const name = tab.textContent!;
      await userEvent.click(tab);
      const panel = within(await main.findByRole('tabpanel', { name }));
      const cards = panel.getAllByRole('listitem');
      expect(cards).toHaveLength(12);
      for (const card of cards) {
        expect(card).toHaveAttribute('data-discovery-card', 'row');
        expect(within(card).getByRole('link')).toHaveAccessibleName(within(card).getByRole('heading').textContent!);
      }
      selections.add(
        panel
          .getAllByRole('listitem')
          .map((item) => item.textContent)
          .join('\n'),
      );
      expect(panel.getByRole('link', { name: `More ${name}` })).toBeInTheDocument();
    }
    expect(selections.size).toBe(4);
    await userEvent.click(rankTabs[0]!);

    const feature = within(main.getByRole('region', { name: spotlight }));
    expect(feature.getAllByRole('listitem')).toHaveLength(6);
    const grouped = within(main.getByRole('region', { name: collection }));
    const groupedTabs = within(grouped.getByRole('tablist', { name: collection })).getAllByRole('tab');
    expect(groupedTabs).toHaveLength(4);
    for (const tab of [groupedTabs[0]!, groupedTabs[1]!]) {
      await userEvent.click(tab);
      const panel = within(await grouped.findByRole('tabpanel', { name: tab.textContent! }));
      expect(panel.getAllByRole('listitem')).toHaveLength(12);
    }
    await userEvent.click(groupedTabs[0]!);
    await expect(rankTabs[0]!).toHaveAttribute('aria-selected', 'true');
    groupedTabs[0]!.blur();
    canvasElement.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
  };
}
