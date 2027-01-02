import { createHash } from 'node:crypto';
import { EVENT_TEMPORAL_PROPERTIES } from '@rezics/filter';
import type { Pool } from 'pg';
import { currentReadSnapshot } from '../access/read-snapshot.ts';
import { hasPretransactionReadSession, withBoundedReadConnection } from '../database/pool.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { routeOf } from '../route/contract.ts';
import { beginTerminalSubjectPopulation } from './public-filter-terminal-population.ts';
import population from './event-population.sql';

type Reader = { pool: Pool; deadline: number };

function current({ pool, deadline }: Reader) {
  if (Date.now() >= deadline || currentReadSnapshot(pool) || hasPretransactionReadSession(pool))
    throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

/** A fresh ordered seek can use the published Global coverage only when every filtering and sorting
 * dependency is enrolled. Check the entire publication at START and FINAL, including all raw IDs at
 * FINAL. Each seek has its own proof. Search independently fences changes across keyset boundaries.
 * Missing coverage switches the first page to the native inventory below. */
export async function beginEventPopulation(
  input: Reader & {
    target: string;
    incarnation: string;
    digest: string;
    routeKey: Uint8Array;
    properties: readonly string[];
  },
) {
  current(input);
  const { pool, deadline, target, incarnation, digest, routeKey } = input;
  const properties = [...new Set([...EVENT_TEMPORAL_PROPERTIES, ...input.properties])];
  if (properties.length > 8 || routeKey.byteLength !== 32) return;
  const close = await beginTerminalSubjectPopulation(pool, {
    target,
    incarnation,
    digest,
    deadline,
    routeDigest: createHash('sha256').update(routeKey).digest('hex'),
    purpose: 'search',
    dependencies: [
      { kind: 'type' },
      { kind: 'order', order: 'id' },
      ...properties.map((property) => ({ kind: 'property' as const, property })),
    ],
  });
  if (!close) return;
  return async (ids: readonly string[]) => {
    current(input);
    return ids.length <= 52 && ids.every((id) => routeOf(id) !== null) && close(ids);
  };
}

const typeWidth = 16;
const nil = '00000000-0000-0000-0000-000000000000';

/** A bounded inventory of original IDs, including hidden ones. Search must resolve each candidate
 * through the independent current selection and viewer check. No field or public count comes from here.
 * Advancing across groups avoids any cap on the number of subtypes in a released family. */
export async function seekEventPopulation(
  input: Reader & {
    types: ReadonlySet<string>;
    after: string | null;
    limit: number;
    charge(work: WorkDimensions): void;
  },
) {
  current(input);
  const { pool, deadline, types, limit, after } = input;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 16 || !types.size) throw new ProblemError('index_not_ready');
  const cursor = after && /^([0-9]+)\.([a-f0-9-]+)$/.exec(after);
  const start = cursor ? Number(cursor[1]) : 0;
  const afterId = cursor ? cursor[2]! : nil;
  if (
    after !== null &&
    (!cursor || start % typeWidth || start >= types.size || (afterId !== nil && routeOf(afterId) === null))
  )
    throw new ProblemError('search_restart_required');
  const family = [...types].sort().slice(start, start + typeWidth);
  const width = limit + 1;
  input.charge({
    candidateKeys: width,
    nativeRows: family.length * width,
    identityMetadataRows: 0,
    emptySeeks: family.length,
    nativePoints: family.length,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(population) + Buffer.byteLength(JSON.stringify(family)) + 512 + width * 128,
  });
  const rows = await withBoundedReadConnection(pool, deadline, (client) =>
    population.run(client, { type_ids: family, after_id: afterId, width }),
  );
  const ids: string[] = [];
  for (const row of rows) {
    if (
      !row.id ||
      !row.ordinal ||
      !family[row.ordinal - 1] ||
      routeOf(row.id) === null ||
      row.id <= (ids.at(-1) ?? afterId)
    )
      throw new ProblemError('index_not_ready');
    ids.push(row.id);
  }
  if (ids.length > width) throw new ProblemError('index_not_ready');
  if (ids.length === width) {
    ids.pop();
    return { ids, next: start + '.' + ids.at(-1)! };
  }
  const following = start + family.length;
  return { ids, next: following === types.size ? null : following + '.' + nil };
}
