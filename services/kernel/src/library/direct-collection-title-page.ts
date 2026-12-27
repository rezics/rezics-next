import { createHash } from 'node:crypto';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { CollectionTitleIndex, OrderedCollectionRow } from './contract/index.ts';
import { collectionPoints, resumeCollection } from './direct-collection-groups.ts';
import { unavailable } from './direct-collection-proof.ts';

export type TitleStart = Parameters<CollectionTitleIndex['advance']>[0];
export type TitleStep = {
  step: number;
  key: Buffer | null;
  terminal: string | null;
  original: string | null;
  occurrence: string | null;
  driver: number | null;
  member: string | null;
};
const hex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const keyDigest = (key: Uint8Array) => createHash('sha256').update(key).digest('hex');

function stale(): never {
  throw new ProblemError('stale_cursor');
}

// Only the private, versioned Search window carries an exclusive split-group
// frontier. The sealed Next locator instead includes its first witness.
export function titlePosition(start: TitleStart, order: string, route: number) {
  if (start === null) return null;
  if (!start || typeof start !== 'object') unavailable();
  if ('after' in start) {
    const { after } = start;
    if (typeof after !== 'string' || Buffer.byteLength(after) > 2048 || 'at' in start) unavailable();
    const hash = after.slice(0, 64);
    if (!hex(hash)) unavailable();
    const last = resumeCollection(after.slice(64), order, route) ?? unavailable();
    return { ...last, hash, inclusive: false };
  }
  if (!hex(start.keyDigest) || !start.at) unavailable();
  const point = collectionPoints([start.at], route)[0] ?? unavailable();
  return { ...point, emitted: false, hash: start.keyDigest, inclusive: true };
}

function decode(row: TitleStep, route: number): OrderedCollectionRow {
  const { key, terminal, original, occurrence } = row;
  if (
    !terminal ||
    !original ||
    !occurrence ||
    routeOf(terminal) === null ||
    routeOf(original) === null ||
    routeOf(occurrence) !== route ||
    row.driver !== 0 ||
    row.member !== original ||
    !Buffer.isBuffer(key) ||
    key.length > 1537
  )
    unavailable();
  const text = key.toString('utf8');
  if ((text !== 'z' && (!text.startsWith('s') || text.length > 513)) || !key.equals(Buffer.from(text))) unavailable();
  return { terminal, original, occurrence, key };
}

function follows(a: OrderedCollectionRow, b: OrderedCollectionRow) {
  const order = Buffer.compare(a.key, b.key);
  if (a.terminal !== b.terminal) return order > 0 || (order === 0 && a.terminal > b.terminal);
  return order === 0 && (a.original !== b.original ? a.original > b.original : a.occurrence > b.occurrence);
}

export function titlePage(
  order: string,
  route: number,
  anchor: ReturnType<typeof titlePosition>,
  limit: number,
  steps: readonly TitleStep[],
) {
  const seed = steps[0];
  if (!seed) stale();
  if (seed.step !== 0) unavailable();
  let previous: OrderedCollectionRow | undefined;
  const rows: OrderedCollectionRow[] = [];
  if (anchor) {
    previous = decode(seed, route);
    if (
      previous.terminal !== anchor.terminal ||
      previous.original !== anchor.original ||
      previous.occurrence !== anchor.occurrence ||
      keyDigest(previous.key) !== anchor.hash
    )
      stale();
    if (anchor.inclusive) rows.push(previous);
  } else if (
    [seed.terminal, seed.original, seed.occurrence, seed.member, seed.driver, seed.key].some((v) => v !== null)
  )
    unavailable();
  const occurrences = new Set([seed.occurrence]);
  const terminals = new Set([seed.terminal]);
  for (let i = 1; i < steps.length; i++) {
    const step = steps[i]!;
    if (step.step !== i || rows.length >= limit) unavailable();
    const row = decode(step, route);
    if (
      occurrences.has(row.occurrence) ||
      (previous && !follows(row, previous)) ||
      (previous?.terminal !== row.terminal && terminals.has(row.terminal))
    )
      unavailable();
    occurrences.add(row.occurrence);
    terminals.add(row.terminal);
    rows.push(row);
    previous = row;
  }
  return {
    rows,
    settle(readable: readonly boolean[]) {
      if (readable.length !== rows.length) unavailable();
      const witnesses: OrderedCollectionRow[] = [];
      let terminal = anchor?.terminal;
      let emitted = anchor?.emitted ?? false;
      for (const [i, row] of rows.entries()) {
        const allowed = readable[i];
        if (typeof allowed !== 'boolean') unavailable();
        if (i === 0 && anchor?.inclusive && !allowed) stale();
        if (terminal !== row.terminal) emitted = false;
        if (allowed && !emitted) witnesses.push(row);
        emitted ||= allowed;
        terminal = row.terminal;
      }
      const last = rows.at(-1);
      const next =
        rows.length === limit && last
          ? keyDigest(last.key) + JSON.stringify([order, last.terminal, last.original, last.occurrence, emitted])
          : null;
      return { witnesses, next };
    },
  };
}
