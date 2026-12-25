import {
  benchmarkPriceFrontier,
  cohortKey,
  type BenchmarkDetail,
  type BenchmarkRanking,
} from '@rezics/document/benchmarks';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useRankingPages } from './ranking-pages';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import { useSubjectLabels } from '../subject/public-labels';
import { conditions, Identity, originName, Summary } from './evidence';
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
  page: number;
  setPage: (page: number) => void;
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
  page,
  setPage,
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
  const { offset, visible: rankings, status, controls } = useRankingPages(sorted, page, setPage);
  const outside = selected.flatMap((key, i) => {
    if (rankings.some((item) => cohortKey(item) === key)) return [];
    const item = filtered.find((item) => cohortKey(item) === key);
    return item ? [{ item, side: i === 0 ? 'A' : 'B' }] : [];
  });
  const labels = useSubjectLabels([
    ...new Set([...rankings, ...outside.map(({ item }) => item)].map((item) => item.releaseId)),
  ]);
  const prefix = useId();
  const apply = (update: Partial<Filters>) => {
    setPage(0);
    change({ ...filters, ...update });
  };
  const active = !!(source || cost || time || efficient);
  const arena = detail.mode === 'arena';
  const score = detail.metric ?? m.benchmark_score();
  return (
    <section className="grid min-w-0 gap-2 @2xl:gap-3" aria-label={m.benchmark_rankings()}>
      {detail.rankings.length > 0 && (
        <>
          <div className="grid min-w-0 grid-cols-2 items-end gap-3 @2xl:grid-cols-[1fr_1fr_auto]">
            <Select
              label={m.library_sort_by()}
              value={sort}
              onChange={(e) => {
                order(e.currentTarget.value as typeof sort);
                setPage(0);
              }}
              options={{
                score,
                costUsd: m.benchmark_cost(),
                durationMs: m.benchmark_duration(),
                tokensPerSecond: m.benchmark_speed(),
                tasks: m.benchmark_coverage(),
              }}
            />
            <Select
              label={m.candidate_source()}
              value={source}
              onChange={(e) => apply({ source: e.currentTarget.value })}
              options={{
                '': m.favorites_filter_all(),
                platform: m.benchmark_platform(),
                external: m.benchmark_external(),
                declared: m.benchmark_declared(),
              }}
            />
            <div className={row + ' empty:hidden col-span-full @2xl:col-auto'}>
              {active && (
                <Button variant="ghost" size="sm" onClick={() => apply(defaults)}>
                  {m.refinement_clear()}
                </Button>
              )}
            </div>
          </div>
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
              <NativeDisclosure
                className="open:w-full"
                label={
                  <>
                    {[m.search_filters(), filterLabel({ ...filters, source: '', efficient: false })]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    <span className={help + ' ms-1 tabular-nums'} role="status">
                      · {m.search_results()} {filtered.length}
                    </span>
                  </>
                }
              >
                <div className="grid gap-3 @xl:grid-cols-2">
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
              </NativeDisclosure>
            </div>
            <p className={help}>
              {ascending ? m.benchmark_lower() : m.benchmark_higher()}
              {sort === 'score' && ' · ' + m.benchmark_complete_first()}
            </p>
          </div>
          {efficient && <p className={help}>{m.benchmark_value_help()}</p>}
        </>
      )}
      {selected.length > 0 && (
        <Button className="justify-self-end" variant="outline" size="sm" onClick={() => select([])}>
          {m.collection_workbench_clear_selection()}
        </Button>
      )}
      {status(
        outside.map(({ item, side }) => (
          <p key={side} className="text-sm">
            <strong>
              {side} · {labels.get(item.releaseId) ?? item.releaseId}
            </strong>{' '}
            · <bdi>{item.provider}</bdi> · {originName(item.origin)} · {conditions(item)}
          </p>
        )),
      )}
      {selected.length === 1 && filtered.length > 1 && (
        <p role="status" className={help}>
          {m.benchmark_pick_pair()}
        </p>
      )}
      {!rankings.length ? (
        <p>{m.benchmark_empty()}</p>
      ) : (
        <ol start={offset + 1} className="divide-y border-y tabular-nums">
          {rankings.map((item, i) => {
            const description = prefix + i;
            const key = cohortKey(item);
            const side = selected.indexOf(key);
            const paired = selected.length === 1 && side === -1;
            return (
              <li
                key={key}
                className={
                  'grid min-w-0 gap-x-3 gap-y-2 py-3 grid-cols-[minmax(0,1fr)_minmax(0,0.52fr)] @3xl:items-center ' +
                  (arena ? '@3xl:grid-cols-[1.4fr_1fr_1fr] ' : '@3xl:grid-cols-[1.4fr_1fr_1fr_auto] ') +
                  (side >= 0 ? 'bg-muted/55' : '')
                }
              >
                <div className="min-w-0" id={description}>
                  <Identity model={item} labels={labels} />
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
      {controls}
    </section>
  );
}
