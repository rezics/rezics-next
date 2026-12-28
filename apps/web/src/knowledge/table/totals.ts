import { cell } from './csv-output';
import { stages, type Property, type Study } from './records';
import { indexKeys, type TextKey } from './text-keys';

export type Choice = Extract<Property, { type: 'choice' }>;
export type Measure = Property | { type: 'text'; key: 'title' | 'source'; name: string };
export type TextMeasure = Extract<Measure, { type: 'text' }>;

export type SummaryCell = {
  kind: 'records' | 'sum' | 'known' | 'missing' | 'low' | 'high' | 'option' | 'repeated' | 'different';
  option?: string;
  value: number | null;
  rows: Study[];
};

export function groupValue(row: Study, group: Choice | undefined) {
  return group ? (row.answers?.[group.key] ?? '') : row.status;
}

function cells(rows: Study[], measure: Measure | undefined, second?: TextMeasure): SummaryCell[] {
  const result: SummaryCell[] = [{ kind: 'records', value: rows.length, rows }];
  if (!measure) return result;
  if (measure.type === 'text') {
    const keys = rows.map<TextKey>((row) =>
      second ? [cell(row, measure.key), cell(row, second.key)] : [cell(row, measure.key)],
    );
    const lookup = indexKeys(keys);
    const repeated: Study[] = [];
    const different: Study[] = [];
    const missing: Study[] = [];
    // Emit each complete set once in first-seen order, even if every row has the same key.
    keys.forEach((key, index) => {
      const peers = lookup(key);
      if (!peers) {
        missing.push(rows[index]!);
        return;
      }
      if (second && key[0] !== key[1]) different.push(rows[index]!);
      if (peers.length > 1 && peers[0] === index) {
        for (const position of peers) repeated.push(rows[position]!);
      }
    });
    result.push({ kind: 'repeated', value: repeated.length, rows: repeated });
    if (second) result.push({ kind: 'different', value: different.length, rows: different });
    result.push({ kind: 'missing', value: missing.length, rows: missing });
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
export function summarizeResults(
  matches: Study[],
  measure: Measure | undefined,
  group: Choice | undefined,
  second?: TextMeasure,
) {
  if (second && (measure?.type !== 'text' || measure.key === second.key))
    throw new Error('Choose two different text fields.');
  const groups = group ? [...group.options, ''] : stages;
  return [
    { value: null, cells: cells(matches, measure, second) },
    ...groups.map((value) => ({
      value,
      cells: cells(
        matches.filter((row) => groupValue(row, group) === value),
        measure,
        second,
      ),
    })),
  ];
}
