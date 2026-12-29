import { Bookmark, Monitor, LibraryBig, Shapes, Users } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { SecondaryNavigation } from '../../shell/secondary-navigation';
import { ZoneSidebar, type ZoneBack } from '../zone-sidebar';
import { AssetCards, AssetShelf } from '../assets/cards';
import { AssetQuery } from '../assets/criteria';
import { assetNavigation } from '../assets/navigation';
import { AssetResults } from '../assets/results';
import { assetVisit, type AssetVisit } from './asset-visit';
import { assetWindow, type AssetWindow } from './asset-browser';
import { AssetCreators, AssetSets, SampleAssetHome } from './asset-home';
import { PreviewAssetDetail } from './asset-detail';
import { useAssetSamples } from './asset-saves';
import { rememberSampleAnchor } from './sample-page';

export function assetPreviewTitle(locale: string, path: string) {
  return assetVisit(locale, path, '').label + ' · REZICS';
}

function origin(visit: AssetVisit): ZoneBack {
  const { path, via, zh } = visit;
  if (!path) return { href: visit.zoneHref('zones'), label: m.zone_directory_heading(), parent: true };
  if (!via) return { href: visit.href(''), label: m.zone_assets(), parent: true };
  if (via.path === 'catalogue') return { href: via.href, label: m.zone_asset_return() };
  const label = via.path ? assetVisit(visit.locale, via.path, '').label : m.zone_asset_discover();
  return { href: via.href, label: zh ? '返回' + label : 'Back to ' + label };
}

function MoreFrom({ visit, catalogue }: { visit: AssetVisit; catalogue: AssetWindow }) {
  const { item, zh, data } = visit;
  if (!item) return null;
  const related = data.assets.filter((work) => work.categoryId === item.categoryId && work !== item).slice(0, 6);
  const author = data.assets
    .filter((work) => work.creatorId === item.creatorId && work !== item && !related.includes(work))
    .slice(0, 3);
  return (
    <div className="mt-8 space-y-8 border-t pt-6">
      {author.length > 0 && (
        <AssetShelf
          title={zh ? item.creator + '的更多作品' : 'More from ' + item.creator}
          href={visit.creatorHref(item.creatorId, 'entry-author')}
          id="entry-author"
        >
          <AssetCards tiles={author.map((work) => catalogue.tile(work, 'artist'))} />
        </AssetShelf>
      )}
      {related.length > 0 && (
        <AssetShelf
          title={item.category}
          id="entry-kind"
          href={visit.link('catalogue', 'entry-kind', new URLSearchParams({ category: item.categoryId }))}
        >
          <AssetCards tiles={related.map((work) => catalogue.tile(work, 'related'))} />
        </AssetShelf>
      )}
    </div>
  );
}

export function AssetPreview({
  locale,
  path,
  search,
  hash,
}: {
  locale: string;
  path: string;
  search: string;
  hash: string;
}) {
  const visit = useMemo(() => assetVisit(locale, path, search), [locale, path, search]);
  const { data, zh, item, selectedId } = visit;
  const { saved, toggle } = useAssetSamples(data);
  const catalogue = useMemo(() => assetWindow(visit, saved), [visit, saved]);
  const { scope, listing } = catalogue;
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const anchor = hash.replace(/^#/, '');
    if (!/^entry-[a-z0-9-]{1,140}$/.test(anchor)) return;
    const target = content.current?.querySelector<HTMLElement>('#' + anchor);
    if (!target) return;
    const restore = () => {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [path, search, hash]);
  const savedHref = visit.saved ? visit.href('my-assets') : visit.link('my-assets');
  const groups = assetNavigation(
    scope,
    [
      {
        id: 'saved',
        label: m.zone_my_assets(),
        icon: Bookmark,
        href: savedHref,
        current: listing.saved,
        count: saved.size,
      },
      {
        id: 'creators',
        label: m.zone_asset_creators(),
        icon: Users,
        href: visit.link('creators'),
        current: path === 'creators' || !!listing.creator,
      },
      {
        id: 'sets',
        label: zh ? '编辑专题' : 'Collections',
        icon: LibraryBig,
        href: visit.link('sets'),
        current: path === 'sets' || !!listing.group,
      },
    ],
    [
      {
        id: 'tasks',
        label: zh ? '按任务浏览' : 'By task',
        items: data.tasks.map(({ id, label }) => ({
          id,
          label,
          href: visit.link('tasks/' + id),
          current: listing.task?.id === id,
        })),
      },
      {
        id: 'related',
        items: [
          { id: 'software', icon: Monitor, label: zh ? '软件专区' : 'Software', href: visit.zoneHref('software') },
        ],
      },
    ],
  );
  return (
    <section data-sample-zone="assets" className="min-w-0">
      <ZoneSidebar
        scope="preview/assets"
        label={scope.name}
        groups={groups}
        back={origin(visit)}
        toggleLabel={m.zone_panel_categories()}
      />
      <SecondaryNavigation
        branding={{ mark: Shapes }}
        menu={{
          label: m.zone_navigation(),
          home: { label: scope.name, href: scope.home, current: !path },
          destinations: [],
        }}
        trail={[]}
        actions={
          <a
            href={savedHref}
            className="ui-touch-target inline-flex items-center gap-1.5 rounded-md px-1 py-2 text-sm font-medium hover:bg-accent"
          >
            <Bookmark aria-hidden className="size-4" />
            {m.zone_my_assets()}
          </a>
        }
      >
        <div
          ref={content}
          onClickCapture={(e) => {
            const link = (e.target as Element).closest<HTMLAnchorElement>('a[id^="entry-"]');
            if (link) rememberSampleAnchor(e, link.id);
          }}
        >
          <AssetQuery key={path + ':' + (scope.selection.query ?? '')} scope={scope} />
          {item ? (
            <>
              <PreviewAssetDetail
                asset={item}
                locale={locale}
                selectedId={selectedId}
                versionHref={visit.versionHref}
                creatorHref={visit.creatorHref(item.creatorId)}
                saved={saved.has(selectedId)}
                onSave={() => toggle(selectedId)}
              />
              <MoreFrom visit={visit} catalogue={catalogue} />
            </>
          ) : !path ? (
            <SampleAssetHome visit={visit} catalogue={catalogue} />
          ) : visit.browse ? (
            <AssetResults
              scope={scope}
              tiles={catalogue.tiles}
              paging={catalogue.paging}
              sort={catalogue.rank}
              pinned={!!visit.creator}
              empty={
                visit.saved && !saved.size ? (
                  <div role="status" className="grid justify-items-center gap-3 py-8">
                    <p>{zh ? '还没有收藏素材版本。' : 'No saved versions yet.'}</p>
                    <a href={scope.all} className="underline">
                      {m.zone_asset_all()}
                    </a>
                  </div>
                ) : null
              }
            >
              {visit.group && <p className="text-pretty text-muted-foreground">{visit.group.summary}</p>}
              {visit.saved && (
                <p className="text-sm text-muted-foreground">
                  {zh
                    ? '此浏览器中的演示收藏，每个版本单独保存。'
                    : 'Demo bookmarks are stored per version in this browser.'}
                </p>
              )}
            </AssetResults>
          ) : (
            <div className="space-y-5">
              <h1 className="text-2xl font-semibold">{visit.label}</h1>
              {path === 'creators' ? (
                <AssetCreators visit={visit} catalogue={catalogue} />
              ) : (
                <AssetSets visit={visit} />
              )}
            </div>
          )}
        </div>
      </SecondaryNavigation>
    </section>
  );
}
