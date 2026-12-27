import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { CollectionWitness } from './contract/index.ts';
import { unavailable } from './direct-collection-proof.ts';

type Frontier = CollectionWitness & { emitted: boolean };
type Reference = CollectionWitness & { driver: number; member: string | null };

function valid({ terminal, original, occurrence }: CollectionWitness, route: number | null) {
  const home = routeOf(occurrence);
  return (
    routeOf(terminal) !== null && routeOf(original) !== null && home !== null && (route === null || home === route)
  );
}

function frontierFields(after: string) {
  if (typeof after !== 'string' || Buffer.byteLength(after) > 2048) unavailable();
  let fields: unknown;
  try {
    fields = JSON.parse(after);
  } catch {
    unavailable();
  }
  if (!Array.isArray(fields) || fields.length !== 5) unavailable();
  return fields;
}

/** Only a versioned server-side order supplies this internal frontier. It is never a client cursor. */
export function resumeCollection(after: string | null, source: string, route: number): Frontier | null {
  if (after === null) return null;
  const fields = frontierFields(after);
  const [basis, terminal, original, occurrence, emitted] = fields;
  const frontier = { terminal, original, occurrence, emitted };
  if (basis !== source) throw new ProblemError('stale_cursor');
  if (typeof emitted !== 'boolean' || !valid(frontier, route)) unavailable();
  return frontier;
}

/** A curated occurrence belongs to its Collection. A sealed occurrence is the retained Subject key. */
export function collectionPoints(witnesses: readonly CollectionWitness[], route: number | null) {
  if (!Array.isArray(witnesses) || witnesses.length > 100) unavailable();
  const terminals = new Set<string>();
  const occurrences = new Set<string>();
  return witnesses.map(({ terminal, original, occurrence }) => {
    const point = { terminal, original, occurrence };
    if (!valid(point, route) || terminals.has(terminal) || occurrences.has(occurrence)) unavailable();
    occurrences.add(occurrence);
    terminals.add(terminal);
    return point;
  });
}

function follows(a: CollectionWitness, b: CollectionWitness) {
  if (a.terminal !== b.terminal) return a.terminal > b.terminal;
  if (a.original !== b.original) return a.original > b.original;
  return a.occurrence > b.occurrence;
}

/** Each readable terminal is settled on its first eligible support. An all-denied prefix leaves
 * the group open. A complete generation contains Subject occurrences only, including manual saves. */
export function settleCollection(
  source: string,
  route: number,
  after: Frontier | null,
  limit: number,
  rows: readonly Reference[],
  readable: readonly boolean[],
) {
  if (rows.length > limit || readable.length !== rows.length) unavailable();
  const witnesses: CollectionWitness[] = [];
  let last = after;
  for (const [index, row] of rows.entries()) {
    if (
      row.driver !== 0 ||
      row.member !== row.original ||
      !valid(row, route) ||
      (last && !follows(row, last)) ||
      typeof readable[index] !== 'boolean'
    )
      unavailable();
    const { terminal, original, occurrence } = row;
    const emitted = last?.terminal === terminal && last.emitted;
    if (!emitted && readable[index]) witnesses.push({ terminal, original, occurrence });
    last = { terminal, original, occurrence, emitted: emitted || readable[index]! };
  }
  const next =
    rows.length === limit && last
      ? JSON.stringify([source, last.terminal, last.original, last.occurrence, last.emitted])
      : null;
  return { witnesses, next };
}

type OutputFrontier = Pick<Frontier, 'terminal' | 'occurrence' | 'emitted'> & { consumed: number };

/** The sealed order uses the retained output key, which may differ from the supporting original. */
export function resumeOutput(after: string | null, source: string, count: number): OutputFrontier | null {
  if (after === null) return null;
  const fields = frontierFields(after);
  const [basis, terminal, occurrence, emitted, consumed] = fields;
  if (basis !== source) throw new ProblemError('stale_cursor');
  if (
    routeOf(terminal) === null ||
    routeOf(occurrence) === null ||
    typeof emitted !== 'boolean' ||
    !Number.isSafeInteger(consumed) ||
    consumed <= 0 ||
    consumed >= count
  )
    unavailable();
  return { terminal, occurrence, emitted, consumed };
}

export function settleOutput(
  source: string,
  count: number,
  after: OutputFrontier | null,
  limit: number,
  rows: readonly CollectionWitness[],
  more: boolean,
  readable: readonly boolean[],
) {
  const consumed = (after?.consumed ?? 0) + rows.length;
  const expectedMore = consumed < count;
  if (
    rows.length > limit ||
    readable.length !== rows.length ||
    consumed > count ||
    more !== expectedMore ||
    (more && rows.length !== limit)
  )
    unavailable();
  const witnesses: CollectionWitness[] = [];
  let last = after;
  for (const [index, row] of rows.entries()) {
    const { terminal, occurrence } = row;
    if (
      !valid(row, null) ||
      typeof readable[index] !== 'boolean' ||
      (last && (terminal < last.terminal || (terminal === last.terminal && occurrence <= last.occurrence)))
    )
      unavailable();
    const emitted = last?.terminal === terminal && last.emitted;
    if (!emitted && readable[index]) witnesses.push(row);
    last = { terminal, occurrence, emitted: emitted || readable[index]!, consumed };
  }
  const next = more && last ? JSON.stringify([source, last.terminal, last.occurrence, last.emitted, consumed]) : null;
  return { witnesses, next };
}
