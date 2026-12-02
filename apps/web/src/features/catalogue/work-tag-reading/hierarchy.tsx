import { useId, useState } from 'react';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';

export type WorkTagSourceRow = readonly [
  id: `g${number}`,
  label: string,
  score: string | null,
  depth: number,
  votes: number | null,
  kind: 'heading' | 'parent' | 'inherited' | 'direct',
  isLie: boolean,
  ignoredScore: boolean,
  spoiler: 'Minor spoiler' | 'Major spoiler' | null,
];

export type WorkTagSourceHierarchy = {
  workId: `v${number}`;
  snapshots: readonly [readonly WorkTagSourceRow[], readonly WorkTagSourceRow[], readonly WorkTagSourceRow[]];
};

const source = 'https://vndb.org';
const linkClass =
  'rounded-sm text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Renders an admitted public source snapshot. Labels, scores and counts come from VNDB. */
export function WorkTagHierarchy({ data, locale }: { data: WorkTagSourceHierarchy; locale: string }) {
  const headingId = useId();
  const [threshold, setThreshold] = useState<0 | 1 | 2>(0);
  const options = { locale: locale as never };
  const labels = [
    m.subject_spoiler_hide({}, options),
    m.settings_spoiler_1_title({}, options),
    m.settings_spoiler_2_title({}, options),
  ];
  const rows = data.snapshots[threshold];
  return (
    <section id="work-tags" aria-labelledby={headingId} data-slot="work-tag-hierarchy" className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
        <h2 id={headingId} className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {m.subject_tags({}, options)}
        </h2>
        <ToggleGroup
          aria-label={m.settings_spoiler_legend({}, options)}
          value={[String(threshold)]}
          onValueChange={([value]) => {
            if (value === '0' || value === '1' || value === '2') setThreshold(Number(value) as 0 | 1 | 2);
          }}
          size="sm"
          spacing={1}
          className="min-w-0 max-w-full flex-wrap"
        >
          {labels.map((label, index) => (
            <ToggleGroupItem
              key={label}
              value={String(index)}
              className="h-auto min-h-8 whitespace-normal text-start text-xs sm:text-sm"
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <ul
        data-slot="work-tag-hierarchy-rows"
        className="min-w-0 [columns:25rem] gap-4 text-[13px] leading-[1.3] sm:ps-5"
      >
        {rows.map((row) => (
          <TagHierarchyRow key={row[0]} row={row} workId={data.workId} />
        ))}
      </ul>
      <p className="border-t border-border pt-2 text-xs text-muted-foreground" lang="en">
        Tag data from{' '}
        <a className={linkClass} href={`${source}/${data.workId}/tags#tags`}>
          The Visual Novel Database
        </a>
        .{' '}
        <a className={linkClass} href="https://opendatacommons.org/licenses/odbl/1-0/">
          ODbL 1.0
        </a>{' '}
        database and{' '}
        <a className={linkClass} href="https://opendatacommons.org/licenses/dbcl/1-0/">
          DbCL 1.0
        </a>{' '}
        contents.{' '}
        <a className={linkClass} href={`${source}/d17#4`}>
          Source licence
        </a>
      </p>
    </section>
  );
}

function TagHierarchyRow({ row, workId }: { row: WorkTagSourceRow; workId: WorkTagSourceHierarchy['workId'] }) {
  const [id, label, score, depth, votes, kind, isLie, ignoredScore, spoiler] = row;
  const href = `${source}/${id}`;
  return (
    <li
      data-tag-id={id}
      data-tag-kind={kind}
      data-tag-depth={depth}
      className="min-w-0 break-inside-avoid data-[tag-kind=heading]:mt-5 data-[tag-kind=heading]:[break-after:avoid-column] first:mt-0"
    >
      {kind === 'heading' ? (
        <h3 className="font-semibold leading-5">
          <a className={linkClass} href={href} lang="en">
            {label}
          </a>
        </h3>
      ) : (
        <div
          className={cn(
            'flex min-w-0 items-baseline gap-1 py-px',
            depth === 0 && 'mt-1',
            kind !== 'direct' && 'text-muted-foreground',
          )}
        >
          <span
            data-slot="work-tag-source-score"
            className="flex w-[3.6rem] shrink-0 items-center gap-1 rounded-sm bg-muted/50 px-1 text-xs tabular-nums"
          >
            <span className="w-5 text-end">{score}</span>
            {score !== null && (
              <span aria-hidden="true" className="h-1.5 w-[1.875rem]">
                <span
                  className={cn('block h-full rounded-sm bg-brand', ignoredScore && 'opacity-40')}
                  style={{ width: `${(Number(score) / 3) * 100}%` }}
                />
              </span>
            )}
          </span>
          {depth > 0 && (
            <span
              aria-hidden="true"
              className="shrink-0 border-t border-muted-foreground/40"
              style={{ width: `${depth * 0.55}em` }}
            />
          )}
          <span className="min-w-0 wrap-anywhere" lang="en">
            <a
              className={cn(
                linkClass,
                kind !== 'direct' && 'text-muted-foreground hover:text-primary',
                isLie && 'line-through',
              )}
              href={href}
            >
              {label}
            </a>
            {spoiler !== null && (
              <sup
                data-slot="work-tag-source-spoiler"
                title={spoiler}
                className={cn(
                  'ms-0.5 text-muted-foreground',
                  spoiler === 'Major spoiler' && 'font-semibold text-destructive',
                )}
              >
                <span aria-hidden="true">S</span>
                <span className="sr-only">{spoiler}</span>
              </sup>
            )}
            {votes !== null && (
              <>
                {' '}
                <a
                  data-slot="work-tag-source-votes"
                  className={cn(linkClass, 'text-muted-foreground tabular-nums hover:text-primary')}
                  href={`${source}/g/links?${new URLSearchParams({ v: workId, t: id })}`}
                >
                  ({votes})
                </a>
              </>
            )}
          </span>
        </div>
      )}
    </li>
  );
}
