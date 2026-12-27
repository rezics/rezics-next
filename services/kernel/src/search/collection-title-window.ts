import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionWitness, WorkDimensions } from '../library/contract/index.ts';
import { routeOf } from '../route/contract.ts';
import create from './collection-title-window-create.sql';
import finish from './collection-title-window-finish.sql';
import open from './collection-title-window-open.sql';
import retire from './collection-title-window-retire.sql';
import save from './collection-title-window-save.sql';
import { isAdmittedSearchPrefix } from './consumer-name.ts';
import { withScopePreparationConnection } from './scope-preparation-store.ts';

export type TitleLocator = CollectionWitness & Readonly<{ keyDigest: string }>;
export type TitleWindowState = Readonly<{
  rows: readonly TitleLocator[];
  after: string | null;
  watermark: string;
  ready: boolean;
}>;

type Input = {
  pool: Pool;
  prefix: string;
  basis: string;
  page: string;
  observation: string;
  deadline: number;
  limit: number;
  charge(work: WorkDimensions): void;
};
type Window = Readonly<{
  episode: string;
  state: TitleWindowState | null;
  save(next: TitleWindowState): Promise<void>;
  finish(watermark: string): Promise<void>;
  retire(): Promise<void>;
}>;
type Slot = {
  episode: string;
  version: string;
  resumed: boolean;
  ready: boolean | null;
  count: number | null;
  after: string | null;
  watermark: string | null;
  locators: string | null;
};

function invalid(): never {
  throw new ProblemError('dependency_unavailable');
}

function digest(value: string) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function progress(value: string) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.includes('\0') ||
    Buffer.byteLength(value) > 2048 ||
    Buffer.from(value).toString() !== value
  )
    invalid();
}

// Persist only fixed tuples, even if the caller's objects carry projection data.
function encode(state: TitleWindowState, limit: number) {
  const { rows, after, watermark, ready } = state;
  if (!Array.isArray(rows) || typeof ready !== 'boolean' || rows.length > limit + 1) invalid();
  if (ready ? after !== null : rows.length > limit || (after === null && rows.length > 0)) invalid();
  if (after !== null) progress(after);
  progress(watermark);
  const terminals = new Set<string>();
  const occurrences = new Set<string>();
  const tuples = [];
  for (const row of rows) {
    if (
      !row ||
      routeOf(row.terminal) === null ||
      routeOf(row.original) === null ||
      routeOf(row.occurrence) === null ||
      !digest(row.keyDigest) ||
      terminals.has(row.terminal) ||
      occurrences.has(row.occurrence)
    )
      invalid();
    terminals.add(row.terminal);
    occurrences.add(row.occurrence);
    tuples.push([row.terminal, row.original, row.occurrence, row.keyDigest]);
  }
  return JSON.stringify(tuples);
}

function decode(slot: Slot, limit: number): TitleWindowState {
  const { ready, watermark, after, locators } = slot;
  if (ready === null || watermark === null || !locators || Buffer.byteLength(locators) > 18787) invalid();
  let parsed: unknown;
  try {
    parsed = JSON.parse(locators);
  } catch {
    invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== slot.count || parsed.length > limit + 1) invalid();
  const rows = parsed.map((entry) => {
    if (!Array.isArray(entry) || entry.length !== 4) invalid();
    const [terminal, original, occurrence, keyDigest] = entry;
    return Object.freeze({ terminal, original, occurrence, keyDigest });
  });
  const state = Object.freeze({ rows: Object.freeze(rows), ready, after, watermark });
  if (encode(state, limit) !== locators) invalid();
  return state;
}

function coverageOnly(previous: TitleWindowState | null, next: TitleWindowState) {
  if (!previous) return false;
  for (const [i, row] of previous.rows.entries()) {
    const current = next.rows[i];
    if (
      !current ||
      current.terminal !== row.terminal ||
      current.original !== row.original ||
      current.occurrence !== row.occurrence ||
      current.keyDigest !== row.keyDigest
    )
      invalid();
  }
  if (previous.ready === next.ready && previous.after === next.after) {
    if (previous.rows.length !== next.rows.length || previous.watermark === next.watermark) invalid();
    return true;
  }
  if (previous.ready || (!next.ready && next.after === null)) invalid();
  return false;
}

/** A dense read pays only a lookup. The first authorized shortfall reserves a
 * slot. Subsequent writes compare the observed episode and version, including
 * when replacing an older page. No authority is derived from saved locators. */
export async function openTitleWindow(input: Input): Promise<Window> {
  const { pool, prefix, basis, page: incoming, observation, limit, deadline, charge } = input;
  if (
    !isAdmittedSearchPrefix(prefix) ||
    !digest(basis) ||
    !digest(incoming) ||
    !digest(observation) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isFinite(deadline)
  )
    invalid();
  const binding = createHash('sha256')
    .update(JSON.stringify(['collection-title/v1', prefix, basis]))
    .digest();
  const page = createHash('sha256')
    .update(JSON.stringify([observation, incoming, limit]))
    .digest();

  function debit(nativeRows: number, nativePoints: number, bytes: number, keys = 0) {
    if (Date.now() >= deadline) invalid();
    charge({
      statements: 1,
      nativeRows,
      nativePoints,
      emptySeeks: nativePoints,
      candidateKeys: keys,
      witnessKeys: keys,
      bytes,
      identityMetadataRows: 0,
    });
  }

  debit(2, 1, 32768, limit + 1);
  const { rows } = await withScopePreparationConnection(pool, deadline, (client) =>
    client.query<Slot>(open.sql, nativeQueryValues(open, { binding, page })),
  );
  const slot = rows[0];
  if (
    Date.now() >= deadline ||
    rows.length > 1 ||
    (slot &&
      (routeOf(slot.episode) === null || typeof slot.resumed !== 'boolean' || !/^[1-9][0-9]*$/.test(slot.version)))
  )
    invalid();
  const state = slot?.resumed ? decode(slot, limit) : null;
  const episode = slot?.resumed ? slot.episode : Bun.randomUUIDv7();
  const key = { binding, episode, page, deadline: new Date(deadline).toISOString() };
  let closed = false;
  function close() {
    if (closed || Date.now() >= deadline) invalid();
    closed = true;
  }
  async function settle(sql: string, values: unknown[]) {
    const result = await withScopePreparationConnection(pool, deadline, (client) => client.query(sql, values));
    if (Date.now() >= deadline) invalid();
    if (result.rowCount !== 1) {
      if (sql === retire.sql) throw new ProblemError('stale_cursor');
      throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
    }
  }

  return {
    episode,
    state,
    async save(next) {
      close();
      const locators = encode(next, limit);
      const coverage = coverageOnly(state, next);
      const { ready, after, watermark } = next;
      const payload = { ...key, locators, ready, after, watermark, count: next.rows.length };
      if (!slot) {
        debit(520, 264, 32768, payload.count);
        await settle(create.sql, nativeQueryValues(create, { ...payload, start: binding[0]! }));
      } else {
        debit(8, 12, 32768, payload.count);
        await settle(
          save.sql,
          nativeQueryValues(save, {
            ...payload,
            previous: slot.episode,
            version: slot.version,
            coverage,
          }),
        );
      }
    },
    async finish(watermark) {
      close();
      if (!slot || !state?.ready) invalid();
      progress(watermark);
      debit(4, 5, 8192);
      await settle(finish.sql, nativeQueryValues(finish, { ...key, version: slot.version, watermark }));
    },
    async retire() {
      close();
      if (!slot || !state) return;
      debit(4, 5, 8192);
      await settle(retire.sql, nativeQueryValues(retire, { ...key, version: slot.version }));
    },
  };
}
