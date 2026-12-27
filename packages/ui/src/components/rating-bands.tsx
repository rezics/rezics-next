import type { CSSProperties, MouseEventHandler, Ref } from 'react';
import { cn } from '../utils.ts';

export type RatingBand = { min: number; max: number; count: number };

/** The caller admits the population and assigns each vote to exactly one displayed range. */
export function RatingBands({
  ref,
  bands,
  label,
  countLabel,
  actionLabel,
  locale,
  slot = 'rating-distribution',
  className,
  linkFor,
}: {
  ref?: Ref<HTMLElement> | undefined;
  bands: readonly RatingBand[];
  label: string;
  countLabel: string;
  actionLabel?: string | undefined;
  locale: string;
  slot?: string;
  className?: string;
  linkFor?:
    | ((index: number) => {
        href: string;
        active: boolean;
        actionLabel?: string | undefined;
        band: number;
        onClick: MouseEventHandler<HTMLAnchorElement> | undefined;
      })
    | undefined;
}) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const total = bands.reduce((sum, band) => sum + band.count, 0);
  if (!total) return null;
  const share = (count: number) => {
    const fraction = count / total;
    if (fraction > 0 && fraction < 0.01) return '<' + percent.format(0.01);
    if (fraction < 1 && fraction > 0.99) return '>' + percent.format(0.99);
    return percent.format(fraction);
  };
  // The compact axis marks upper bounds. Keep the actual intervals and totals on each target.
  const compact = bands.length === 10 && bands.every((band, index) => band.max === index + 1);
  const peak = Math.max(1, ...bands.map(({ count }) => count));
  return (
    <figure ref={ref} aria-label={label} data-slot={slot} className={cn('@container/chart m-0 min-w-0', className)}>
      {linkFor && actionLabel && (
        <figcaption className={cn('mb-1 text-sm font-medium', compact && '@max-xl/chart:sr-only')}>
          {actionLabel}
        </figcaption>
      )}
      <ol
        className={cn(
          'grid text-sm tabular-nums @xl/chart:grid-flow-col @xl/chart:auto-cols-fr @xl/chart:gap-1 @xl/chart:text-center',
          compact && '@max-xl/chart:grid-cols-10 @max-xl/chart:text-center',
        )}
        aria-label={label}
      >
        {bands.map((band, index) => {
          const link = linkFor?.(index);
          const action = link?.actionLabel ?? actionLabel;
          const range = number.format(band.min) + (band.max !== band.min ? '–' + number.format(band.max) : '');
          const ratio = band.count / peak;
          const content = (
            <>
              <span
                className={cn(
                  'font-medium group-hover:underline @xl/chart:row-start-3',
                  compact && '@max-xl/chart:sr-only',
                )}
              >
                {range}
              </span>
              {compact && (
                <span aria-hidden className="row-start-2 font-medium group-hover:underline @xl/chart:hidden">
                  {number.format(band.max)}
                </span>
              )}
              <span
                aria-hidden
                className={cn(
                  'flex items-end @xl/chart:h-16 @xl/chart:justify-center',
                  compact && '@max-xl/chart:h-11 @max-xl/chart:justify-center',
                )}
              >
                <span
                  className={cn(
                    'bg-brand',
                    compact
                      ? 'h-(--bar) w-5/6 max-w-12 rounded-sm @xl/chart:w-3/4 @xl/chart:rounded-b-none'
                      : 'h-2 w-(--bar) rounded-e-sm @xl/chart:h-(--bar) @xl/chart:w-3/4 @xl/chart:max-w-12 @xl/chart:rounded-t-sm @xl/chart:rounded-b-none',
                  )}
                  style={{ '--bar': ratio ? `max(2px, ${ratio * 100}%)` : '0%' } as CSSProperties}
                />
              </span>
              <span
                className={cn(
                  'text-end text-muted-foreground @xl/chart:row-start-1 @xl/chart:text-center',
                  compact && '@max-xl/chart:sr-only',
                )}
              >
                <span className="sr-only">{countLabel} </span>
                {number.format(band.count)}
                <span className="text-xs @xl/chart:block"> ({share(band.count)})</span>
              </span>
            </>
          );
          const grid = cn(
            'grid items-center gap-1 min-h-10 pointer-coarse:min-h-11 @xl/chart:row-span-3 @xl/chart:grid-cols-1 @xl/chart:grid-rows-subgrid wrap-anywhere',
            compact ? 'grid-cols-1' : 'grid-cols-[4rem_1fr_6rem]',
          );
          const detail = compact
            ? `${range} · ${countLabel} ${number.format(band.count)} (${share(band.count)})`
            : undefined;
          return (
            <li key={band.min} className="min-w-0 @xl/chart:row-span-3 @xl/chart:grid @xl/chart:grid-rows-subgrid">
              {link ? (
                <a
                  href={link.href}
                  onClick={link.onClick}
                  aria-current={link.active || undefined}
                  data-star-band={link.band}
                  title={detail}
                  className={cn(
                    grid,
                    'group rounded-md py-1 underline-offset-4 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring',
                    link.active && 'bg-muted underline',
                  )}
                >
                  {content}
                  {action && <span className="sr-only">{action}</span>}
                </a>
              ) : (
                <div title={detail} className={grid}>
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
