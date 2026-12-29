import { YEARLY_GOAL_METRICS } from './limits.ts';

export { YEARLY_GOAL_METRICS };
export const YEARLY_COMPLETION_GOAL_METRIC: 'completed_consumption_occurrences' = YEARLY_GOAL_METRICS[0];
export type YearlyGoalMetric = (typeof YEARLY_GOAL_METRICS)[number];

/** Audio targets use whole playback seconds. */
export const YEARLY_GOAL_LIMITS = {
  completed_consumption_occurrences: 1_000,
  books: 1_000,
  pages: 1_000_000,
  seconds: 36_000_000,
} as const satisfies Record<YearlyGoalMetric, number>;

export function isYearlyGoalMetric(value: unknown): value is YearlyGoalMetric {
  return YEARLY_GOAL_METRICS.some((metric) => metric === value);
}

export function validYearlyGoalTarget(metric: YearlyGoalMetric, target: unknown): target is number {
  return typeof target === 'number' && Number.isInteger(target) && target >= 1 && target <= YEARLY_GOAL_LIMITS[metric];
}
