import { sortName } from './title-sort-key.ts';
export { sortName } from './title-sort-key.ts';
import { collectSemanticRecordFacts } from './record-source-set.ts';
import type { Release } from '@rezics/definitions';
import type { FactRow } from './item.ts';
import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import type { Pool } from 'pg';
import { withConnection } from '../database/pool.ts';
import { slotView } from './slots.ts';
import readSubject from './read-holder-facts.sql';
import { subjectLabel } from './public-subject-facts.ts';
export { subjectLabel } from './public-subject-facts.ts';

/** Exact decimal order under C collation, including ordinals beyond Number's precision. */
export function positionKey(value: unknown): string {
  const text = typeof value === 'string' ? value : (value as { amount?: unknown } | null)?.amount;
  if (typeof text !== 'string') return '1';
  const match = /^([+-]?)([0-9]+)(?:\.([0-9]+))?$/.exec(text);
  if (!match) return '1';
  const digits = (match[2]! + (match[3] ?? '')).replace(/^0+/, '');
  if (!digits) return '01';

  // Bias any decimal point position in a storable string into ten decimal digits.
  // Keep the exponent of 100 even though only its leading 1 needs storing.
  const exponent = digits.length - (match[3]?.length ?? 0);
  let end = digits.length;
  while (digits[end - 1] === '0') end--;
  const magnitude = String(5_000_000_000 + exponent) + digits.slice(0, end);

  // A proper prefix sorts first for positive values and last for negatives.
  // Terminate before appending any month and day to a year.
  return match[1] === '-'
    ? '00' + magnitude.replace(/[0-9]/g, (c) => String(9 - Number(c))) + '~'
    : '02' + magnitude + '!';
}

export function dateOrderKey(value: unknown): string {
  const time = (value as { time?: unknown } | null)?.time;
  if (typeof time !== 'string') return '1';
  const match = /^([+-][0-9]+)-(\d{2})-(\d{2})T/.exec(time);
  if (!match) return '1';
  return positionKey(match[1]) + match[2] + match[3];
}

export function holderKeys(facts: readonly FactRow[], type: string) {
  const labels: Record<string, string> = {};
  const dates: string[] = [];
  for (const fact of facts) {
    if (fact.kind === 'label' && fact.language !== null) {
      if (fact.operation === 'retract') delete labels[fact.language];
      else if (typeof fact.body === 'string') labels[fact.language] = fact.body;
    }
    const body = fact.body as { rank?: string; value?: { type: string; content?: unknown } };
    if (
      fact.property === 'schema:datePublished' &&
      fact.operation === 'assert' &&
      body.rank !== 'deprecated' &&
      body.value?.type === 'value'
    )
      dates.push(dateOrderKey(body.value.content));
  }
  const label = subjectLabel(labels);
  return {
    source_type: type,
    label,
    name: label ? '0' + [...sortName(label)].slice(0, 256).join('') : '1',
    date: dates.sort()[0] ?? '1',
    dates,
  };
}

export function labelOrderKey(labels: Record<string, string>): string {
  const label = subjectLabel(labels);
  return label ? '0' + [...sortName(label)].slice(0, 256).join('') : '1';
}

/** Holder identity facts used to derive link keys; it never walks relation slots. */
export async function holderFacts(
  tx: CommandTransaction,
  subject: string,
  _release?: Release,
): Promise<{ type: string; facts: FactRow[]; revision: number }> {
  const rows = await readSubject.run(tx, { route: routeOf(subject)!, subject_id: subject });
  const type = rows[0]?.type;
  if (!type) throw new Error('Link holder is missing');
  const facts: FactRow[] = rows
    .filter((row) => row.kind === 'label')
    .map((row) => ({ ...row, kind: 'label' as const, operation: row.operation as FactRow['operation'] }));
  facts.push(...(await slotView(tx, subject, 'schema:datePublished')).facts);
  await collectSemanticRecordFacts(tx, subject, facts);
  return { type, facts, revision: rows[0]!.revision! };
}

/** The identity keys needed by one page of target-key re-emission. */
export async function readHolderKeys(pool: Pool, subject: string) {
  return withConnection(pool, async (client) => {
    const identity = await holderFacts(client, subject);
    return holderKeys(identity.facts, identity.type);
  });
}
