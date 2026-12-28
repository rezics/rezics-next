import { isYearlyGoalMetric, type YearlyGoalMetric } from '@rezics/progress';

function readYear(value: unknown) {
  if (value === undefined) return undefined;
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^[1-9][0-9]{0,3}$/.test(text)) return 'invalid' as const;
  return Number(text);
}

/** Keep malformed values distinct from omitted fields so a link cannot select another goal. */
export function yearlyGoalSearch(search: Record<string, unknown>): {
  year: number | 'invalid' | undefined;
  metric?: YearlyGoalMetric | 'invalid';
} {
  const year = readYear(search.year);
  if (search.metric === undefined) return { year };
  return { year, metric: isYearlyGoalMetric(search.metric) ? search.metric : 'invalid' };
}
