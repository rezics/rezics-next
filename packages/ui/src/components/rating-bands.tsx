import type { CSSProperties, MouseEventHandler } from 'react';
import { cn } from '../utils.ts';

export type RatingBand = { min: number; max: number; count: number };

/** The caller admits the population and assigns each vote to exactly one displayed range. */
export function RatingBands({
  bands,
  label,
  countLabel,
  actionLabel,
  locale,
  slot = 'rating-distribution',
  className,
  linkFor,
}: {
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
  const compact = !!linkFor && bands.length === 10;
  const peak = Math.max(1, ...bands.map(({ count }) => count));
  return (
    <figure aria-label={label} data-slot={slot} className={cn('@container/chart m-0 min-w-0', className)}>
      {linkFor && actionLabel && <figcaption className="mb-1 text-sm font-medium">{actionLabel}</figcaption>}
      <ol
        className={cn(
          'grid text-sm tabular-nums @xl/chart:grid-flow-col @xl/chart:auto-cols-fr @xl/chart:gap-1 @xl/chart:text-center',
          compact &&
            '@[18rem]/chart:@max-xl/chart:grid-cols-5 @[18rem]/chart:@max-xl/chart:gap-x-2 @[18rem]/chart:@max-xl/chart:gap-y-1 @[18rem]/chart:@max-xl/chart:text-center @[18rem]/chart:@max-xl/chart:text-xs',
        )}
        aria-label={label}
      >
        {bands.map((band, index) => {
          const link = linkFor?.(index);
          const range = number.format(band.min) + (band.max !== band.min ? '–' + number.format(band.max) : '');
          const ratio = band.count / peak;
          const content = (
            <>
              <span className="font-medium group-hover:underline @xl/chart:row-start-3">{range}</span>
              <span
                aria-hidden
                className={cn(
                  'flex items-end @xl/chart:h-16 @xl/chart:justify-center',
                  compact &&
                    '@[18rem]/chart:@max-xl/chart:row-start-2 @[18rem]/chart:@max-xl/chart:rounded-sm @[18rem]/chart:@max-xl/chart:bg-muted',
                )}
              >
                <span
                  className="h-2 w-(--bar) rounded-e-sm bg-brand @xl/chart:h-(--bar) @xl/chart:w-3/4 @xl/chart:max-w-12 @xl/chart:rounded-t-sm @xl/chart:rounded-b-none"
                  style={{ '--bar': ratio ? `max(2px, ${ratio * 100}%)` : '0%' } as CSSProperties}
                />
              </span>
              <span
                className={cn(
                  'text-end text-muted-foreground @xl/chart:row-start-1 @xl/chart:text-center',
                  compact && '@[18rem]/chart:text-center',
                )}
              >
                <span className="sr-only">{countLabel} </span>
                {number.format(band.count)}
                <span className={cn('text-xs @xl/chart:block', compact && '@[18rem]/chart:block')}>
                  {' '}
                  ({share(band.count)})
                </span>
              </span>
            </>
          );
          const grid =
            'grid grid-cols-[4rem_1fr_6rem] items-center gap-1 min-h-10 pointer-coarse:min-h-11 @xl/chart:row-span-3 @xl/chart:grid-cols-1 @xl/chart:grid-rows-subgrid wrap-anywhere';
          return (
            <li key={band.min} className="min-w-0 @xl/chart:row-span-3 @xl/chart:grid @xl/chart:grid-rows-subgrid">
              {link ? (
                <a
                  href={link.href}
                  onClick={link.onClick}
                  aria-label={
                    actionLabel
                      ? `${actionLabel} · ${range} · ${countLabel} ${number.format(band.count)} (${share(band.count)})`
                      : undefined
                  }
                  aria-current={link.active || undefined}
                  data-star-band={link.band}
                  className={cn(
                    grid,
                    compact && '@[18rem]/chart:@max-xl/chart:grid-cols-1 @[18rem]/chart:@max-xl/chart:gap-y-1',
                    'group rounded-md py-1 underline-offset-4 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring',
                    link.active && 'bg-muted underline',
                  )}
                >
                  {content}
                </a>
              ) : (
                <div className={grid}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
