import { cohortKey, type BenchmarkRanking } from '@rezics/document/benchmark-tasks';
import type { Compact } from './model.ts';

type Sample = { scores: number[]; cost: number[]; time: number[]; speed: number[] };
const mean = (values: number[]) => (values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : null);
type Metric = Compact['left'];
/** Repeated runs cannot give one task more weight than another. Keep missing measurements unknown. */
export function rankingTable(lower: boolean) {
  const cohorts = new Map<
    string,
    {
      keys: Pick<Metric, 'origin' | 'releaseId' | 'provider' | 'settings'>;
      tasks: Map<number, Sample>;
      samples: number;
    }
  >();
  return {
    add(row: Metric, task: number, score: number | undefined) {
      const key = cohortKey(row);
      const { origin, releaseId, provider, settings } = row;
      const cohort = cohorts.get(key) ?? {
        keys: { origin, releaseId, provider, ...(settings ? { settings } : {}) },
        tasks: new Map<number, Sample>(),
        samples: 0,
      };
      const sample = cohort.tasks.get(task) ?? { scores: [], cost: [], time: [], speed: [] };
      if (score !== undefined) sample.scores.push(score);
      if (row.costUsd !== undefined) sample.cost.push(row.costUsd);
      if (row.durationMs !== undefined) sample.time.push(row.durationMs);
      if (row.durationMs && row.outputTokens !== undefined)
        sample.speed.push((row.outputTokens * 1000) / row.durationMs);
      cohort.tasks.set(task, sample);
      cohort.samples++;
      cohorts.set(key, cohort);
    },
    results(): BenchmarkRanking[] {
      return [...cohorts.values()]
        .map(({ keys, tasks, samples }) => {
          const values = [...tasks.values()];
          const average = (field: keyof Sample) =>
            mean(values.flatMap((s) => (s[field].length ? [mean(s[field])!] : [])));
          return {
            ...keys,
            tasks: values.filter((s) => s.scores.length).length,
            samples,
            score: average('scores'),
            // A provider missing even one charge cannot look cheaper by omitting it.
            costUsd: values.reduce((n, value) => n + value.cost.length, 0) === samples ? average('cost') : null,
            durationMs: average('time'),
            tokensPerSecond: average('speed'),
          };
        })
        .sort((a, b) =>
          a.score === null ? Number(b.score !== null) : b.score === null ? -1 : (lower ? 1 : -1) * (a.score - b.score),
        );
    },
  };
}
