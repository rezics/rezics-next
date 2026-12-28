import { validYearlyGoalTarget, type YearlyGoalMetric } from '@rezics/progress';

/** A decimal count stays in its own unit. A bare listening target means whole hours. */
export function parseGoalTarget(metric: YearlyGoalMetric, input: string): number | undefined {
  if (metric !== 'seconds') {
    const target = Number(input);
    return /^[0-9]+$/.test(input) && validYearlyGoalTarget(metric, target) ? target : undefined;
  }
  const parts = /^([0-9]{1,5})(?::([0-5][0-9])(?::([0-5][0-9]))?)?$/.exec(input);
  if (!parts) return;
  const target = Number(parts[1]) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0);
  return validYearlyGoalTarget(metric, target) ? target : undefined;
}

export function formatGoalTarget(metric: YearlyGoalMetric, target: number) {
  if (metric !== 'seconds') return String(target);
  const hours = Math.floor(target / 3600);
  const minutes = Math.floor(target / 60) % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(target % 60).padStart(2, '0')}`;
}
