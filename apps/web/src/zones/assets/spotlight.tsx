import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

export type AssetFeature = {
  title: string;
  caption: string;
  href: string;
  action: string;
  image: ReactNode;
  summary?: string | undefined;
  focus?: string | undefined;
};

export function AssetSpotlight({
  feature,
  pages,
  index,
  select,
}: {
  feature: AssetFeature;
  pages: number;
  index: number;
  select: (index: number) => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const change = (step: number) => {
    if (pages > 1) select((index + step + pages) % pages);
  };
  return (
    <div className="@container/banner min-w-0">
      <section
        aria-label={m.zone_asset_focus()}
        className="relative isolate flex w-full min-h-48 @3xl/banner:aspect-[3.8] overflow-hidden rounded-xl bg-slate-900 text-white @xl/banner:min-h-56 @3xl/banner:min-h-64 @5xl/banner:min-h-72"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          start.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const touch = event.changedTouches[0],
            point = start.current;
          start.current = null;
          if (!point || !touch || pages < 2) return;
          const delta = point.x - touch.clientX;
          if (Math.abs(delta) > 55 && Math.abs(delta) > Math.abs(point.y - touch.clientY) * 2)
            change(delta > 0 ? 1 : -1);
        }}
      >
        <div className="absolute inset-0 -z-20 [&_img]:size-full [&_img]:object-cover [&_img]:object-[73%_5%]">
          {feature.image}
        </div>
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-slate-950/85 via-slate-950/40 to-transparent @xl/banner:via-slate-950/30" />
        <div className="flex w-full flex-col items-start justify-center gap-3 px-5 py-6 @xl/banner:px-10 @xl/banner:py-9">
          <div aria-live="polite" aria-atomic className="grid w-[86%] gap-2 @xl/banner:w-[68%]">
            <span className="text-xs font-medium tracking-wide text-white/95 @xl/banner:text-sm">
              {feature.caption}
            </span>
            <h2 className="line-clamp-2 text-2xl leading-tight font-bold text-balance wrap-anywhere @xl/banner:text-4xl">
              {feature.title}
            </h2>
            {feature.summary && (
              <p className="hidden max-w-sm text-sm leading-6 text-pretty text-white/95 @xl/banner:line-clamp-2">
                {feature.summary}
              </p>
            )}
          </div>
          <a
            href={feature.href}
            id={feature.focus}
            className="mt-1 inline-flex min-h-10 max-w-[60%] items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold wrap-anywhere text-slate-950 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white @xl/banner:max-w-[68%]"
          >
            {feature.action}
            <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        </div>
        {pages > 1 && (
          <div className="absolute end-2 bottom-2 flex items-center rounded-full bg-slate-950/65 text-white backdrop-blur-sm @xl/banner:end-5 @xl/banner:bottom-4">
            <Button
              variant="ghost"
              size="icon"
              className="ui-touch-target rounded-full hover:bg-white/20 hover:text-white"
              aria-label={m.collection_discovery_previous()}
              onClick={() => change(-1)}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <span className="hidden text-xs tabular-nums @min-[22rem]/banner:inline">
              {index + 1} / {pages}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="ui-touch-target rounded-full hover:bg-white/20 hover:text-white"
              aria-label={m.collection_discovery_next()}
              onClick={() => change(1)}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

export function AssetShortcuts({
  items,
}: {
  items: readonly { id: string; label: string; href: string; icon: LucideIcon }[];
}) {
  return (
    <nav aria-label={m.zone_asset_browse()} className="@container/shortcuts">
      <ul className="grid grid-cols-2 gap-2 @xl/shortcuts:grid-cols-3 @xl/shortcuts:gap-3">
        {items.map(({ id, label, icon: Icon, href }) => (
          <li key={id} className="min-w-0">
            <a
              id={'entry-task-' + id}
              href={href}
              className="flex h-full min-h-11 items-center gap-2 rounded-lg border px-2.5 py-2 text-sm font-medium wrap-anywhere hover:bg-accent @xl/shortcuts:px-4"
            >
              <Icon aria-hidden className="size-[1.125rem] shrink-0 text-primary" />
              {label}
              <ChevronRight aria-hidden className="ms-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
