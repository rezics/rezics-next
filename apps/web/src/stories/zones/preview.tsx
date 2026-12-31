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
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../paraglide/runtime.js';
import { ApplicationShell } from '../../routes/__root';
import { exposureQuery, sessionQuery } from '../../session/query';
import { setStoryRequestContext, storyAccountId, storySessionCsrfToken } from '../../../.storybook/react-start';
import { prepareZoneFollow } from '../../kernel/fake/zone-follow';
import { useStoryVisitor, type StoryVisitor } from '../support/visitor';
import { StorySavedResources } from '../support/story-saved-resources';
import { NotFoundPage } from '../../shell/route-state';
import { SampleFrame } from '../../zones/previews/sample-frame';
import { sampleVisit, type SampleZone } from '../../zones/previews/sample-page';
import { findZonePreview, zonePreviews } from '../../zones/previews/preview-zones';
import { bindPreviewNavigation } from '../support/preview-navigation';
import { AssetPreview } from '../../zones/previews/asset-preview';
import { previewAddress } from '../../zones/previews/address';

const ZonePreviewContext = createContext<{
  zone: SampleZone;
  toolbar?: ReactNode;
  targets: ReadonlyMap<string, string>;
} | null>(null);

function PreviewPage() {
  const { zone: slug, _splat: path = '' } = previewRoute.useParams();
  const { publicHref, searchStr, hash } = useLocation();
  const preview = useContext(ZonePreviewContext);
  if (slug === 'assets')
    return (
      <div data-sample-location={publicHref}>
        <AssetPreview locale={getLocale()} path={path} search={searchStr} hash={hash} />
      </div>
    );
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
        followTargetId={preview?.targets.get(slug)}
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
  preview = kind === 'assets' ? undefined : zonePreviews[kind],
  visitor: fixedVisitor,
  toolbar,
}: {
  kind: keyof typeof zonePreviews | 'assets';
  visitor?: StoryVisitor;
  path?: string;
  search?: string;
  preview?: SampleZone;
  toolbar?: ReactNode;
}) {
  const visitor = useStoryVisitor(fixedVisitor);
  const locale = getLocale();
  const entry = previewAddress(locale)(preview?.slug ?? kind, path, new URLSearchParams(search));
  return <PreviewRouter key={visitor + entry} visitor={visitor} entry={entry} preview={preview} toolbar={toolbar} />;
}

function PreviewRouter({
  entry,
  preview,
  toolbar,
  visitor,
}: {
  entry: string;
  preview: SampleZone | undefined;
  toolbar?: ReactNode;
  visitor: StoryVisitor;
}) {
  const [targets] = useState(() => new Map(Object.keys(zonePreviews).map((slug) => [slug, crypto.randomUUID()])));
  useEffect(() => {
    if (visitor !== 'Signed In') return;
    const cleanups = Array.from(targets.values(), prepareZoneFollow);
    return () => cleanups.forEach((release) => release());
  }, [targets, visitor]);
  const [{ client, router }] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    setStoryRequestContext({ visitor, url: entry });
    client.setQueryData(
      sessionQuery.queryKey,
      visitor === 'Signed In'
        ? { state: 'signed-in', subject: storyAccountId(), csrfToken: storySessionCsrfToken() }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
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
      onLocation: (url) => setStoryRequestContext({ visitor, url }),
      onLimitation: () => undefined,
    });
    return () => {
      unbind();
      router.history.destroy();
      client.clear();
    };
  }, [client, router, visitor]);

  return (
    <QueryClientProvider client={client}>
      <StorySavedResources signedIn={visitor === 'Signed In'}>
        <ZonePreviewContext value={preview ? { zone: preview, toolbar, targets } : null}>
          <RouterProvider router={router} />
        </ZonePreviewContext>
      </StorySavedResources>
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

export function discoveryHomePlay(heading: string, spotlight: string, collection: string, paged = false) {
  return async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const phone = canvasElement.ownerDocument.defaultView!.innerWidth < 640;
    const firstCount = paged ? (phone ? 6 : 9) : 12;
    await expect(await main.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const rankList = within(main.getByRole('tablist', { name: 'Discover' }));
    const rankTabs = rankList.getAllByRole('tab');
    const selections = new Set<string>();
    expect(rankTabs.map((tab) => tab.textContent)).toEqual(['Trending', 'Popular', 'New', 'Updated']);
    for (const tab of rankTabs) {
      const name = tab.textContent!;
      await userEvent.click(tab);
      const panel = within(await main.findByRole('tabpanel', { name }));
      const cards = await waitFor(() => {
        const visible = panel.getAllByRole('listitem');
        expect(visible).toHaveLength(firstCount);
        return visible;
      });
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
    if (paged) {
      const name = rankTabs[0]!.textContent!;
      const panel = within(await main.findByRole('tabpanel', { name }));
      const grid = panel.getByRole('region', { name });
      const cards = within(grid).getAllByRole('listitem');
      await expect(new Set(cards.map((card) => Math.round(card.getBoundingClientRect().top))).size).toBe(3);
      await expect(grid.scrollHeight).toBeLessThanOrEqual(grid.clientHeight + 1);
      await expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth + 1);
      await expect(getComputedStyle(within(cards[0]!).getByRole('heading')).webkitLineClamp).toBe('2');
      await userEvent.click(panel.getByRole('button', { name: 'Next items' }));
      await waitFor(() => expect(grid).toHaveAttribute('data-discovery-page', '2'));
      await expect(within(grid).getAllByRole('listitem')).toHaveLength(12 - firstCount);
      await userEvent.click(panel.getByRole('button', { name: 'Previous items' }));
      await waitFor(() => expect(grid).toHaveAttribute('data-discovery-page', '1'));
    }

    const feature = within(main.getByRole('region', { name: spotlight }));
    expect(feature.getAllByRole('listitem')).toHaveLength(6);
    const grouped = within(main.getByRole('region', { name: collection }));
    const groupedTabs = within(grouped.getByRole('tablist', { name: collection })).getAllByRole('tab');
    expect(groupedTabs).toHaveLength(4);
    for (const tab of [groupedTabs[0]!, groupedTabs[1]!]) {
      await userEvent.click(tab);
      const panel = within(await grouped.findByRole('tabpanel', { name: tab.textContent! }));
      await waitFor(() => expect(panel.getAllByRole('listitem')).toHaveLength(firstCount));
    }
    await userEvent.click(groupedTabs[0]!);
    await expect(rankTabs[0]!).toHaveAttribute('aria-selected', 'true');
    groupedTabs[0]!.blur();
    canvasElement.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
  };
}
