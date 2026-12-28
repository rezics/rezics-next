import { Menu } from '@rezics/ui/menu';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import {
  benchmarkPriceFrontier,
  cohortKey,
  type BenchmarkDetail,
  type BenchmarkRanking,
} from '@rezics/document/benchmark-tasks';
import { Button } from '@rezics/ui/shadcn/button';
import { pageBand, pageBody, useRankingPages } from './ranking-pages';
import { useId, useRef, useLayoutEffect } from 'react';
import { m } from '../paraglide/messages.js';
import { useSubjectLabels } from '../subject/public-labels';
import { originName } from './evidence-controls';
import { conditions, Identity, Summary } from './evidence';
import { help, number, row, Select, Text } from './shared';

export const defaults = { source: '', cost: '', time: '', efficient: false };
export type Filters = typeof defaults;

export function rankingRows(
  detail: BenchmarkDetail,
  releaseId: string | undefined,
  { source, cost, time, efficient }: Filters,
) {
  const candidates = detail.rankings.filter(
    (item) =>
      (!releaseId || releaseId === item.releaseId) &&
      (!source || item.origin === source) &&
      (!cost || (item.costUsd !== null && item.costUsd <= Number(cost))) &&
      (!time || (item.durationMs !== null && item.durationMs <= Number(time))),
  );
  return efficient ? benchmarkPriceFrontier(detail, candidates) : candidates;
}

export function filterLabel({ source, cost, time, efficient }: Filters) {
  return [
    source && originName(source as BenchmarkRanking['origin']),
    cost && m.benchmark_cost() + ' ≤ ' + cost,
    time && m.benchmark_duration() + ' ≤ ' + time,
    efficient && m.benchmark_value(),
  ]
    .filter(Boolean)
    .join(' · ');
}

export type RankingOrder = 'score' | 'durationMs' | 'costUsd' | 'tokensPerSecond' | 'tasks';
type Props = {
  anchor: string | undefined;
  locate: (key: string | undefined) => void;
  sort: RankingOrder;
  order: (sort: RankingOrder) => void;
  detail: BenchmarkDetail;
  filtered: BenchmarkRanking[];
  filters: Filters;
  change: (next: Filters) => void;
  selected: string[];
  select: (keys: string[]) => void;
  inspect: (keys: string[], opener: HTMLButtonElement) => void;
};

export function Rankings({
  detail,
  filtered,
  filters,
  change,
  selected,
  select,
  inspect,
  anchor,
  locate,
  sort,
  order,
}: Props) {
  const { source, cost, time, efficient } = filters;
  const ascending = sort === 'durationMs' || sort === 'costUsd' || (sort === 'score' && detail.lowerIsBetter);
  const sorted = filtered.toSorted((a, b) => {
    if (sort === 'score') {
      const coverage = Number(b.tasks === detail.taskCount) - Number(a.tasks === detail.taskCount);
      if (coverage) return coverage;
    }
    const x = a[sort],
      y = b[sort];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return ascending ? x - y : y - x;
  });
  const {
    start,
    offset,
    visible: rankings,
    status,
    controls,
  } = useRankingPages(sorted, anchor, locate, m.benchmark_rankings());
  const choices = selected.flatMap((key, i) => {
    const index = sorted.findIndex((item) => cohortKey(item) === key);
    const item = sorted[index];
    return item ? [{ item, index, key, side: i === 0 ? 'A' : 'B' }] : [];
  });
  const labels = useSubjectLabels([
    ...new Set([...rankings, ...choices.map(({ item }) => item)].map((item) => item.releaseId)),
  ]);
  const list = useRef<HTMLOListElement>(null);
  const jump = useRef<number | null>(null);
  function focusRow(index: number) {
    const target = list.current?.children[index - offset]?.querySelector('button');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }
  useLayoutEffect(() => {
    if (jump.current === null) return;
    focusRow(jump.current);
    jump.current = null;
  }, [offset]);
  const prefix = useId();
  const apply = (update: Partial<Filters>) => {
    change({ ...filters, ...update });
  };
  const active = !!(source || cost || time || efficient);
  const arena = detail.mode === 'arena';
  const score = detail.metric ?? m.benchmark_score();
  return (
    <section className="grid min-w-0 gap-2 @2xl:gap-3" aria-label={m.benchmark_rankings()}>
      {detail.rankings.length > 0 && (
        <>
          <ListToolbar
            label={m.benchmark_rankings()}
            className="items-end gap-3"
            filters={
              <div className="min-w-36 flex-1">
                <Select
                  label={m.candidate_source()}
                  value={source}
                  onValueChange={(source) => apply({ source })}
                  options={{
                    '': m.favorites_filter_all(),
                    platform: m.benchmark_platform(),
                    external: m.benchmark_external(),
                    declared: m.benchmark_declared(),
                  }}
                />
              </div>
            }
            sort={
              <SortMenu<RankingOrder>
                label={m.library_sort_by()}
                value={sort}
                onValueChange={(value) => {
                  order(value);
                  locate(anchor && selected.includes(anchor) ? anchor : selected[0]);
                }}
                options={[
                  { value: 'score', label: score },
                  { value: 'costUsd', label: m.benchmark_cost() },
                  { value: 'durationMs', label: m.benchmark_duration() },
                  { value: 'tokensPerSecond', label: m.benchmark_speed() },
                  { value: 'tasks', label: m.benchmark_coverage() },
                ]}
              />
            }
            actions={
              active && (
                <Button variant="ghost" size="sm" onClick={() => apply(defaults)}>
                  {m.refinement_clear()}
                </Button>
              )
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <div className={row + ' grow gap-x-3'}>
              {detail.rankings.some((item) => item.costUsd !== null) && (
                <Button
                  size="sm"
                  variant={efficient ? 'default' : 'outline'}
                  aria-pressed={efficient}
                  onClick={() => apply({ efficient: !efficient })}
                >
                  {m.benchmark_value()}
                </Button>
              )}
              <Menu
                title={m.search_filters()}
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-control-sm h-auto max-w-full flex-wrap whitespace-normal"
                  >
                    {[m.search_filters(), filterLabel({ ...filters, source: '', efficient: false })]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    <span className={help + ' ms-1 tabular-nums'} role="status">
                      · {m.search_results()} {filtered.length}
                    </span>
                  </Button>
                }
                content={
                  <div className="grid min-w-0 gap-3">
                    <Text
                      type="number"
                      min={0}
                      step="any"
                      label={m.guide_maximum() + ' · ' + m.benchmark_cost()}
                      value={cost}
                      onChange={(e) => apply({ cost: e.currentTarget.value })}
                    />
                    <Text
                      type="number"
                      min={0}
                      step="any"
                      label={m.guide_maximum() + ' · ' + m.benchmark_duration()}
                      value={time}
                      onChange={(e) => apply({ time: e.currentTarget.value })}
                    />
                  </div>
                }
              />
            </div>
            <p className={help}>
              {ascending ? m.benchmark_lower() : m.benchmark_higher()}
              {sort === 'score' && ' · ' + m.benchmark_complete_first()}
            </p>
          </div>
          {efficient && <p className={help}>{m.benchmark_value_help()}</p>}
        </>
      )}
      <div ref={start} className={pageBody + ' gap-2'}>
        <div className={row + ' justify-between empty:hidden ' + (status ? pageBand : '')}>
          {status}
          {selected.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => select([])}>
              {m.collection_workbench_clear_selection()}
            </Button>
          )}
        </div>
        {sorted.length > rankings.length &&
          choices.map(({ item, side, index, key }) => (
            <button
              key={key}
              type="button"
              className="ui-touch-target min-w-0 text-left text-sm hover:underline underline-offset-4"
              onClick={() => {
                if (index >= offset && index < offset + rankings.length) focusRow(index);
                else {
                  jump.current = index;
                  locate(key);
                }
              }}
            >
              <strong className="underline">
                {side} · #{index + 1} ·{' '}
                {labels.get(item.releaseId) ??
                  shortenIdentifier(
                    item.releaseId,
                    filtered.map((entry) => entry.releaseId),
                  )}
              </strong>
              {' · '}
              <bdi>{item.provider}</bdi> · {originName(item.origin)} · {conditions(item)}
            </button>
          ))}
        {selected.length === 1 && filtered.length > 1 && (
          <p role="status" className={help}>
            {m.benchmark_pick_pair()}
          </p>
        )}
        {!rankings.length ? (
          <p>{m.benchmark_empty()}</p>
        ) : (
          <ol
            ref={list}
            start={offset + 1}
            className={'divide-y border-b tabular-nums ' + (status && !selected.length ? '-mt-2' : 'border-t')}
          >
            {rankings.map((item, i) => {
              const description = prefix + i;
              const key = cohortKey(item);
              const side = selected.indexOf(key);
              const paired = selected.length === 1 && side === -1;
              return (
                <li
                  key={key}
                  data-ranking-key={key}
                  className={
                    'grid min-w-0 focus-within:bg-muted/55 gap-x-3 gap-y-2 py-3 grid-cols-[minmax(0,1fr)_minmax(0,0.52fr)] @3xl:items-center ' +
                    (arena ? '@3xl:grid-cols-[1.4fr_1fr_1fr] ' : '@3xl:grid-cols-[1.4fr_1fr_1fr_auto] ') +
                    (side >= 0 ? 'bg-muted/55' : '')
                  }
                >
                  <div className="min-w-0" id={description}>
                    <Identity model={item} labels={labels} position={offset + i + 1} />
                  </div>
                  <div className="grid content-start gap-1 min-w-0 text-right @3xl:text-left [&>span]:justify-end @3xl:[&>span]:justify-start">
                    <div className={row + ' gap-x-2 justify-end @3xl:justify-start'}>
                      <span className={help}>{score}</span>
                      <strong className="text-xl">{number(item.score, 6)}</strong>
                      {detail.mode !== 'reported' && item.score !== null && item.tasks === detail.taskCount && (
                        <meter
                          min={0}
                          max={1}
                          value={item.score}
                          className="hidden @3xl:block h-2 w-16"
                          aria-label={score}
                        />
                      )}
                    </div>
                    <Summary item={item} total={detail.taskCount} />
                  </div>
                  <dl className="col-span-full grid grid-cols-3 gap-x-3 gap-y-1 text-sm @3xl:col-auto @3xl:grid-cols-1">
                    {[
                      [m.benchmark_cost(), number(item.costUsd, 8), 'costUsd'],
                      [m.benchmark_duration(), number(item.durationMs, 1), 'durationMs'],
                      [m.benchmark_speed(), number(item.tokensPerSecond, 1), 'tokensPerSecond'],
                    ].map(([term, value, metric]) => (
                      <div key={term} className="flex flex-wrap flex-col @3xl:flex-row @3xl:justify-between gap-x-2">
                        <dt className="text-muted-foreground">{term}</dt>
                        <dd className={sort === metric ? 'font-semibold' : undefined}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {!arena && (
                    <div className="col-span-full flex flex-wrap items-center gap-2 @3xl:col-auto @3xl:grid @3xl:gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="ui-control-sm"
                        aria-describedby={description}
                        onClick={(e) => inspect([key], e.currentTarget)}
                      >
                        {m.authored_evidence()}
                      </Button>
                      {filtered.length > 1 && (
                        <Button
                          size="sm"
                          variant={side >= 0 ? 'default' : 'ghost'}
                          className="ui-control-sm"
                          aria-describedby={description}
                          aria-pressed={side >= 0}
                          onClick={(e) => {
                            if (paired) inspect([...selected, key], e.currentTarget);
                            else select(side >= 0 ? selected.filter((k) => k !== key) : [key]);
                          }}
                        >
                          {side >= 0
                            ? (side ? 'B' : 'A') + ' · ' + m.condition_remove()
                            : paired
                              ? m.board_compare_with()
                              : m.board_compare_action()}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {controls}
    </section>
  );
}
