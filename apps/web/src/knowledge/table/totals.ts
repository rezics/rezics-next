import { stages, type Property, type Study } from './records';

export type Choice = Extract<Property, { type: 'choice' }>;
export type Measure = Property | { type: 'text'; key: 'title' | 'source'; name: string };

export type SummaryCell = {
  kind: 'records' | 'sum' | 'known' | 'missing' | 'low' | 'high' | 'option' | 'repeated';
  option?: string;
  value: number | null;
  rows: Study[];
};

export function groupValue(row: Study, group: Choice | undefined) {
  return group ? (row.answers?.[group.key] ?? '') : row.status;
}

function cells(rows: Study[], measure: Measure | undefined): SummaryCell[] {
  const result: SummaryCell[] = [{ kind: 'records', value: rows.length, rows }];
  if (!measure) return result;
  if (measure.type === 'text') {
    // A repeat includes the first occurrence. Keep exact spellings and group in first-seen order.
    const byText = new Map<string, Study[]>();
    const missing: Study[] = [];
    const key = measure.key;
    for (const row of rows) {
      const value = key === 'title' || key === 'source' ? row[key] : row.answers?.[key];
      if (typeof value !== 'string' || !value.trim()) {
        missing.push(row);
        continue;
      }
      const peers = byText.get(value);
      if (peers) peers.push(row);
      else byText.set(value, [row]);
    }
    const repeated = Array.from(byText.values())
      .filter((peers) => peers.length > 1)
      .flat();
    result.push(
      { kind: 'repeated', value: repeated.length, rows: repeated },
      { kind: 'missing', value: missing.length, rows: missing },
    );
    return result;
  }
  const answer = (row: Study) => row.answers?.[measure.key];
  const missing = rows.filter((row) => answer(row) === undefined);

  if (measure.type === 'count') {
    const known = rows.filter((row) => answer(row) !== undefined);
    const values = known.map((row) => Number(answer(row)));
    // 200 × 999,999,999 fits exactly. An empty sum is unknown, even in a nonempty group.
    const sum = values.length ? values.reduce((a, b) => a + b, 0) : null;
    const low = values.length ? Math.min(...values) : null;
    const high = values.length ? Math.max(...values) : null;
    result.push(
      { kind: 'sum', value: sum, rows: known },
      { kind: 'known', value: known.length, rows: known },
      { kind: 'low', value: low, rows: known.filter((row) => answer(row) === low) },
      { kind: 'high', value: high, rows: known.filter((row) => answer(row) === high) },
    );
  } else {
    for (const option of measure.options) {
      const contributors = rows.filter((row) => answer(row) === option);
      result.push({ kind: 'option', option, value: contributors.length, rows: contributors });
    }
  }
  result.push({ kind: 'missing', value: missing.length, rows: missing });
  return result;
}

// Supply the entire ordered result of matchingRows. null means all groups and '' means an unanswered choice.
export function summarizeResults(matches: Study[], measure: Measure | undefined, group: Choice | undefined) {
  const groups = group ? [...group.options, ''] : stages;
  return [
    { value: null, cells: cells(matches, measure) },
    ...groups.map((value) => ({
      value,
      cells: cells(
        matches.filter((row) => groupValue(row, group) === value),
        measure,
      ),
    })),
  ];
}
