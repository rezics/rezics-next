import { isAssetList, pickText, type CompositionNode } from '@rezics/composition';
import { Cover, usableCoverVariants } from '@rezics/ui/cover';
import { ArrowRight, ChevronRight, Users } from 'lucide-react';
import { useState } from 'react';
import { nativeTypeListPage, type NativeTypeListPage } from '../../features/pages/type-list-page-admission';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { ReceivedZonePage } from '../receive';
import type { ZoneSlotProjection } from '../slots';
import { assetListHref, zoneListMemberHref, zoneVisitHref, type ZoneVisit } from '../visit';
import { zoneLabel } from '../zone-identity';
import { ZoneMenuTrigger } from '../zone-sidebar';
import { AssetCards, AssetShelf, type AssetPaging } from './cards';
import { AssetQuery } from './criteria';
import { type AssetScope, type AssetTile } from './model';
import { assetMark, assetNavigation } from './navigation';
import { AssetResults, type AssetSort } from './results';
import { AssetShortcuts, AssetSpotlight } from './spotlight';

type Row = NativeTypeListPage['subjects'][number];
function picture(row: Row, title: string) {
  const cover = coverOf(row.summary);
  // Withheld artwork is handled on the Subject, where its reveal and credit controls are independent.
  if (!cover || cover.withheld || !usableCoverVariants(cover.variants).length) return;
  return (
    <Cover
      subject={coverSubject(row.id, title, row.summary, row.type)}
      cover={cover}
      src={coverSrc}
      ratio="16:9"
      size="fill"
      decorative
      crop={{ fit: 'cover' }}
    />
  );
}

/** Materialize the reader from one admitted native window. Missing, withdrawn and failed reads
 * stay with the existing page renderer, including its recovery controls. */
export function discoveryPage(
  page: ReceivedZonePage,
  visit: ZoneVisit,
  slots: ZoneSlotProjection,
  nodes: ReadonlyMap<string, CompositionNode>,
) {
  const list = [...nodes.values()].find((node) => slots.readableLists.has(node.props.id) && isAssetList(node));
  if (!list || !isAssetList(list) || visit.target.kind !== 'route') return;
  const node = list.props.id;
  const key = slots.plan.nodes[node];
  const loaded = key && slots.reads[key];
  if (!key || !loaded || loaded.status !== 200) return;
  const result = nativeTypeListPage(slots.plan.reads[key], loaded.body, list.props);
  const facets = result?.assetFacets;
  if (!result || !facets) return;
  const { locale } = visit;
  const selection = visit.selection?.asset ?? { node };
  const initial = !visit.selection?.asset && !visit.cursor;
  const name = zoneLabel(page.zone, locale)?.text ?? m.zone_assets();
  const scope: AssetScope = {
    name,
    locale,
    facets,
    selection,
    initial,
    home: assetListHref(visit),
    all: assetListHref(visit, { node }),
    channels: facets.channels,
    categories: list.props.discovery.categories.map(({ title, id, parent }) => ({
      id,
      label: pickText(title, locale).text,
      ...(parent ? { parent } : {}),
    })),
    href: (next) => assetListHref(visit, next),
  };
  const tiles = result.subjects.map((row): AssetTile => {
    const { text, lang } = pickText(row.labels, locale);
    const match = row.asset!;
    const author = match.authors[0];
    const exact = selection.formats || selection.channel || selection.licenses || selection.compatibleWith;
    const id = (exact && match.version?.id) || row.id;
    return {
      id: row.id,
      title: text,
      lang,
      summary: row.summary?.description?.value,
      href: zoneListMemberHref({ page, visit }, node, id),
      format: match.format,
      license: match.license,
      cover: picture(row, text),
      creator: author ? { label: author.label, href: scope.href({ node, author: author.id }) } : undefined,
    };
  });
  const sort: AssetSort = {
    active: selection.sort ?? String(list.props.sort),
    items: [
      {
        value: 'collections',
        label: m.zone_asset_order_saved(),
        href: scope.href({ ...selection, sort: 'collections' }),
      },
      { value: 'name', label: m.zone_asset_order_name(), href: scope.href({ ...selection, sort: 'name' }) },
    ],
  };
  const paging: AssetPaging = {
    next: result.next ? zoneVisitHref({ ...visit, cursor: result.next, focus: node }) : undefined,
  };
  const spotlights = tiles
    .filter((tile) => tile.cover)
    .slice(0, 3)
    .map((tile) => ({
      ...tile,
      href: zoneListMemberHref({ page, visit }, node, tile.id, 'feature'),
    }));
  const [, subject, row] = visit.focus?.split('.') ?? [];
  const feature =
    row === 'feature'
      ? Math.max(
          0,
          spotlights.findIndex((item) => item.id === subject),
        )
      : 0;
  return {
    node,
    scope,
    tiles,
    sort,
    paging,
    spotlights,
    feature,
    first: visit.cursor ? scope.href(selection) : undefined,
  };
}
export type NativeAssetPage = NonNullable<ReturnType<typeof discoveryPage>>;

function AssetLanding({ page }: { page: NativeAssetPage }) {
  const { scope, tiles } = page;
  const { selection, facets, href } = scope;
  const roots = scope.categories.filter((item) => !item.parent);
  const shortcuts = roots
    .filter((item) => facets.total === undefined || facets.categories.some((option) => option.id === item.id))
    .slice(0, 6)
    .map((item) => ({ ...item, href: href({ ...selection, category: item.id }), icon: assetMark(item.id) }));
  const [selected, select] = useState(page.feature);
  const index = page.spotlights[selected] ? selected : 0;
  const lead = page.spotlights[index];
  return (
    <div className="min-w-0 space-y-6" data-asset-home>
      <div className="space-y-4">
        {lead && (
          <div data-zone-row="feature">
            <AssetSpotlight
              pages={page.spotlights.length}
              index={index}
              select={select}
              feature={{
                title: lead.title,
                summary: lead.summary,
                caption: [m.zone_asset_focus(), lead.format, lead.creator?.label].filter(Boolean).join(' · '),
                image: (
                  <div className="absolute end-0 top-1/2 w-full -translate-y-1/2 @xl/banner:w-[74%] @xl/banner:mask-l-from-65%">
                    {lead.cover}
                  </div>
                ),
                action: m.zone_asset_show(),
                href: lead.href,
              }}
            />
          </div>
        )}
        {!!shortcuts.length && <AssetShortcuts items={shortcuts} />}
      </div>
      <AssetShelf
        title={page.sort.active === 'collections' ? m.zone_asset_order_saved() : m.zone_asset_browse()}
        href={scope.all}
      >
        {tiles.length ? (
          <AssetCards tiles={tiles.slice(0, 6)} />
        ) : (
          <p role="status" className="text-muted-foreground">
            {m.zone_asset_empty()}
          </p>
        )}
      </AssetShelf>
      {!!scope.channels.length && (
        <AssetShelf title={m.zone_asset_channels()}>
          <div className="flex flex-wrap gap-2">
            {scope.channels.map((row) => (
              <a
                className="ui-touch-target inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent"
                key={row.id}
                href={href({ ...selection, channel: row.id })}
              >
                {row.label}
                <span className="text-xs text-muted-foreground tabular-nums">{row.count}</span>
                <ChevronRight aria-hidden className="size-4" />
              </a>
            ))}
          </div>
        </AssetShelf>
      )}
      {tiles.length > 6 && (
        <AssetShelf title={m.zone_asset_all()} href={scope.all}>
          <AssetCards tiles={tiles.slice(6)} />
        </AssetShelf>
      )}
      {!!facets.authors.length && (
        <AssetShelf title={m.zone_asset_creators()}>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-x-5">
            {facets.authors.map((row) => (
              <li key={row.id}>
                <a
                  href={href({ ...selection, author: row.id })}
                  className="flex min-h-12 items-center gap-2 border-b py-2 text-sm font-medium hover:underline"
                >
                  <Users aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="wrap-anywhere">{row.label}</span>
                  <span className="ms-auto text-muted-foreground tabular-nums">{row.count}</span>
                  <ArrowRight aria-hidden className="size-4 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </AssetShelf>
      )}
    </div>
  );
}

export function ZoneAssetPage({
  page,
  pinned,
  embedded,
}: {
  page: NativeAssetPage;
  pinned: boolean;
  embedded: boolean;
}) {
  const { scope, first } = page;
  return (
    <>
      {embedded ? (
        <div className="mb-3 flex justify-end">
          <ZoneMenuTrigger
            label={scope.name}
            scope={'preview/' + page.node}
            groups={assetNavigation(scope)}
            toggleLabel={m.zone_panel_categories()}
          />
        </div>
      ) : (
        <AssetQuery key={scope.selection.query ?? ''} scope={scope} />
      )}
      {scope.initial ? (
        <AssetLanding key={page.feature} page={page} />
      ) : (
        <AssetResults
          headingLevel={2}
          scope={scope}
          tiles={page.tiles}
          sort={page.sort}
          paging={page.paging}
          pinned={pinned}
          tools={
            first && (
              <a
                className="ui-touch-target inline-flex items-center gap-1 text-sm font-medium hover:underline"
                href={first}
              >
                {m.zone_directory_first_page()}
              </a>
            )
          }
        />
      )}
    </>
  );
}
