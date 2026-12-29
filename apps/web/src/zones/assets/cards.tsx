import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, BookmarkCheck, ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { AssetTile } from './model';

export function AssetPicture({ tile, eager = false }: { tile: AssetTile; eager?: boolean }) {
  return tile.art ? (
    <img alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" src={tile.art} className="size-full object-cover" />
  ) : (
    (tile.cover ?? (
      <span className="grid size-full place-items-center bg-muted text-muted-foreground">
        <ImageOff aria-hidden className="size-7" />
      </span>
    ))
  );
}
export function AssetCards({ tiles }: { tiles: readonly AssetTile[] }) {
  return (
    <div className="@container/cards min-w-0">
      <ul
        className="grid grid-cols-2 items-start gap-x-3 gap-y-5 @xl/cards:grid-cols-3 @xl/cards:gap-x-4 @6xl/cards:grid-cols-4"
        data-asset-grid
      >
        {tiles.map((tile) => (
          <li key={tile.id} data-asset-card={tile.id} className="min-w-0">
            <a
              href={tile.href}
              id={tile.focus}
              lang={tile.lang}
              className="group block scroll-mt-28 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <div className="relative isolate aspect-video overflow-hidden rounded-lg bg-muted">
                <div className="absolute inset-0 motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]">
                  <AssetPicture tile={tile} />
                </div>
                {tile.format && (
                  <span className="absolute start-1.5 bottom-1.5 z-10 max-w-[90%] truncate rounded bg-slate-950/80 px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-white">
                    {tile.format}
                  </span>
                )}
                {tile.saved && (
                  <span className="absolute end-1.5 top-1.5 rounded bg-slate-950/80 p-1 text-white">
                    <BookmarkCheck aria-label={m.zone_asset_detail_saved()} className="size-4" />
                  </span>
                )}
              </div>
              <h3 className="mt-2 line-clamp-2 text-sm leading-snug font-semibold wrap-anywhere group-hover:underline @xl/cards:text-base">
                {tile.title}
              </h3>
            </a>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-5 text-muted-foreground @xl/cards:text-[0.8125rem]">
              {tile.creator?.href ? (
                <a
                  className="relative max-w-full truncate hover:text-foreground hover:underline"
                  href={tile.creator.href}
                >
                  {tile.creator.label}
                </a>
              ) : (
                tile.creator && <span className="max-w-full truncate">{tile.creator.label}</span>
              )}
              {tile.creator && tile.license && <span aria-hidden>·</span>}
              {tile.license && (
                <span className="max-w-full truncate" title={tile.license}>
                  {tile.license}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AssetShelf({
  title,
  href,
  children,
  id,
}: {
  title: string;
  href?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section aria-label={title} className="min-w-0 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold wrap-anywhere">{title}</h2>
        {href && (
          <a
            id={id}
            href={href}
            aria-label={m.zone_asset_open({ name: title })}
            className="ui-touch-target inline-flex shrink-0 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            {m.zone_asset_see_all()}
            <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
          </a>
        )}
      </div>
      {children}
    </section>
  );
}

export type AssetPaging = { previous?: string | undefined; next?: string | undefined; page?: number; pages?: number };
export function AssetPager({ paging }: { paging: AssetPaging }) {
  const { previous, next, page, pages } = paging;
  if (!previous && !next) return null;
  // Native cursors indicate continuation only. A numbered window belongs to the local sample.
  if (!page && next)
    return (
      <div className="flex justify-center" data-asset-pager>
        <Button
          nativeButton={false}
          variant="outline"
          className="ui-touch-target"
          render={<a href={next} rel="next" />}
        >
          {m.collection_discovery_next()}
          <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
        </Button>
      </div>
    );
  return (
    <div className="flex shrink-0 items-center justify-center gap-1" data-asset-pager>
      <Button
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        disabled={!previous}
        aria-label={m.collection_discovery_previous()}
        {...(previous ? { nativeButton: false, render: <a href={previous} /> } : {})}
      >
        <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
      </Button>
      {page && pages && (
        <span className="px-2 text-sm tabular-nums">
          {page} / {pages}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        disabled={!next}
        aria-label={m.collection_discovery_next()}
        {...(next ? { nativeButton: false, render: <a href={next} /> } : {})}
      >
        <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
      </Button>
    </div>
  );
}
