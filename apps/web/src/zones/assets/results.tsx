import { ChoiceField } from '@rezics/ui/choice-field';
import { useRouter } from '@tanstack/react-router';
import { ChevronRight, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ZoneColumns } from '../../shell/zone-panels';
import { AssetCards, AssetPager, type AssetPaging } from './cards';
import { ActiveCriteria, AssetFilters, AssetFilterTrigger } from './criteria';
import { assetPath, countFor, currentTool, pickBucket, type AssetScope, type AssetTile } from './model';

export type AssetSort = { active: string; items: { value: string; label: string; href: string }[] };
export function AssetResults({
  scope,
  tiles,
  sort,
  paging,
  pinned,
  children,
  empty,
  tools,
  headingLevel = 1,
}: {
  scope: AssetScope;
  tiles: AssetTile[];
  sort: AssetSort;
  paging: AssetPaging;
  headingLevel?: 1 | 2;
  pinned?: boolean;
  children?: ReactNode;
  empty?: ReactNode;
  tools?: ReactNode;
}) {
  const router = useRouter();
  const { selection: s, facets, href } = scope;
  const path = assetPath(scope);
  const filtered = !!(
    s.query ||
    s.channel ||
    s.category ||
    s.formats ||
    s.licenses ||
    s.compatibleWith ||
    (s.author && !scope.creator)
  );
  const tool = currentTool(scope);
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const heading =
    scope.heading ??
    scope.creator?.label ??
    pickBucket(facets.authors, s.author)?.label ??
    tool?.label ??
    path.at(-1)?.label ??
    (s.query ? m.search_results() : m.zone_asset_all());
  const branch = scope.categories.filter((item) => item.parent === s.category && countFor(scope, item) !== 0);
  const title =
    facets.total === undefined ? null : (
      <span className="font-normal text-muted-foreground tabular-nums">
        {facets.total.toLocaleString(scope.locale)}
      </span>
    );
  const chooser = (
    <div className={pinned ? '@3xl/columns:hidden' : undefined}>
      <AssetFilterTrigger scope={scope} />
    </div>
  );
  return (
    <div className="min-w-0 space-y-4" data-asset-results>
      {path.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm text-muted-foreground">
          <a href={scope.home} className="hover:underline">
            {m.zone_asset_discover()}
          </a>
          {path.map(({ id, label }) => (
            <span key={id} className="inline-flex min-w-0 items-center gap-1">
              <ChevronRight aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
              <a className="wrap-anywhere hover:underline" href={href({ ...s, category: id })}>
                {label}
              </a>
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading className="text-2xl font-semibold wrap-anywhere">
          {heading} {title}
        </Heading>
        {tools}
      </div>
      {children}
      {(s.category || s.channel || scope.scoped) && branch.length > 0 && (
        <nav aria-label={m.zone_asset_categories()} className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {branch.map((row) => (
            <a
              key={row.id}
              className="ui-touch-target inline-flex min-h-8 items-center gap-1.5 text-sm hover:underline"
              href={href({ ...s, category: row.id })}
            >
              {row.label}
              <span className="text-xs text-muted-foreground tabular-nums">{countFor(scope, row)}</span>
            </a>
          ))}
        </nav>
      )}
      <ZoneColumns
        label={m.search_filters()}
        drawerOnSmall
        inspector={
          pinned && (
            <>
              <h2 className="text-base font-semibold">{m.search_filters()}</h2>
              <AssetFilters scope={scope} key={JSON.stringify(s)} />
            </>
          )
        }
      >
        <div className="@container/actions space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="min-w-0 basis-full @2xl/actions:flex-1">
              <ActiveCriteria scope={scope} clear={tiles.length > 0} />
            </div>
            <div className="ms-auto flex max-w-full flex-wrap items-center gap-2">
              <ChoiceField
                aria-label={m.search_sort_label()}
                value={sort.active}
                items={sort.items}
                className="w-auto max-w-full"
                onValueChange={(value) => {
                  const next = sort.items.find((item) => item.value === value);
                  if (next) void router.navigate({ href: next.href });
                }}
              />
              {chooser}
            </div>
          </div>
          {tiles.length ? (
            <AssetCards tiles={tiles} />
          ) : (
            (empty ?? (
              <div role="status" className="grid justify-items-center gap-3 py-12 text-center">
                <SearchX aria-hidden className="size-8 text-muted-foreground" />
                <p>{m.zone_asset_empty()}</p>
                {filtered && (
                  <a
                    className="ui-touch-target inline-flex items-center text-sm underline"
                    href={href({ node: s.node })}
                  >
                    {m.collection_filter_clear()}
                  </a>
                )}
                {scope.scoped && (
                  <a className="ui-touch-target inline-flex items-center text-sm underline" href={scope.all}>
                    {m.zone_asset_all()}
                  </a>
                )}
              </div>
            ))
          )}
          <AssetPager paging={paging} />
        </div>
      </ZoneColumns>
    </div>
  );
}
