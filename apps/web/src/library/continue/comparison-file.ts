import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import { noteLimit, pairId, pairRecord, type ComparisonNote, type PairRecord } from './comparison-notes';

const format = 'https://rezics.com/formats/reading-pairs';
const fileSchema = v.strictObject({
  format: v.literal(format),
  version: v.literal(1),
  sourceAccountId: hostedId,
  pairs: v.pipe(
    v.array(pairRecord),
    v.minLength(1),
    v.maxLength(noteLimit),
    v.check((rows) => new Set(rows.map(({ pair }) => pairId(pair))).size === rows.length),
  ),
});

export function comparisonFile(reader: string, notes: ComparisonNote[]) {
  const pairs = notes.map(({ pair, text }) => ({ pair, text }));
  const file = v.parse(fileSchema, { format, version: 1, sourceAccountId: reader, pairs });
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function readComparisonFile(file: File, reader: string) {
  if (!file.size || file.size > 1024 * 1024) throw new Error('Invalid pair file size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const input = JSON.parse(text) as unknown;
  if (
    typeof input !== 'object' ||
    !input ||
    !('pairs' in input) ||
    !Array.isArray(input.pairs) ||
    input.pairs.length > noteLimit
  )
    throw new Error('Invalid pair count');
  const parsed = v.parse(fileSchema, input, { abortEarly: true });
  return parsed.sourceAccountId === reader ? parsed.pairs : undefined;
}

type Difference = { key: string; incoming: PairRecord; local?: ComparisonNote };

export function comparePairs(notes: ComparisonNote[], pairs: PairRecord[]) {
  const existing = new Map(notes.map((row) => [pairId(row.pair), row]));
  const additions: Difference[] = [];
  const conflicts: Difference[] = [];
  for (const incoming of pairs) {
    const key = pairId(incoming.pair);
    const local = existing.get(key);
    if (!local) additions.push({ key, incoming });
    else if (incoming.text !== local.text) conflicts.push({ key, incoming, local });
  }
  return {
    rows: [...conflicts, ...additions],
    added: additions.length,
    different: conflicts.length,
    identical: pairs.length - conflicts.length - additions.length,
  };
}
