import type { PoolClient } from 'pg';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import { accessCheck, type Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { readReleasedIdentityMappingsInSnapshot } from '../../semantic/identity-adapters/identity-epoch-read.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../../tokens/list-cursor.ts';
import {
  KnowledgeInvalidCursorError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
} from '../knowledge-model.ts';
import { digest } from './model.ts';
import { visible } from './disclosure.ts';

const beforeAll = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
export type BenchmarkReader = Pick<KnowledgeDependencies, 'pool' | 'clock' | 'tokens' | 'access'>;
type Filter = { id?: string; cursor?: string; subjectId?: string; releaseId?: string };

// These lists span account homes. A position pins the topology and the original Subjects
// defining this list. Never follow an old filter into a newly published identity mapping.
async function source(client: PoolClient, ids: string[]) {
  const generation = await readNativePartitionCoverage(client);
  if (!generation) throw new ProblemError('partition_unavailable');
  const mappings = ids.length ? (await readReleasedIdentityMappingsInSnapshot(client, ids)).mappings : [];
  const selected = [];
  for (const mapping of mappings) {
    if (mapping.state !== 'mapped') return null;
    selected.push([mapping.original, mapping.terminal, String(mapping.epoch)]);
  }
  return digest(JSON.stringify([generation, selected]));
}

export async function benchmarkWindow(
  deps: BenchmarkReader,
  actor: Actor,
  list: 'reports' | 'receipts' | 'entries' | 'versions',
  filter: Filter,
  deadline: number,
) {
  let viewer: string | null = null;
  if (actor.kind === 'account' && actor.scopes.includes('account:read')) {
    const check = await accessCheck(
      deps.access,
      actor,
      'account:read',
      { route: routeOf(actor.accountId)!, id: actor.accountId },
      { pool: deps.pool, deadline },
    );
    if (await withReadTransaction(deps.pool, (client) => check(client), deadline)) viewer = actor.accountId;
  }
  const limit = list === 'entries' ? 16 : 12;
  const binding: ListCursorBinding = {
    route: 'GET /v1/benchmarks',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      list,
      id: filter.id ?? null,
      subjectId: filter.subjectId ?? null,
      releaseId: filter.releaseId ?? null,
      personal: viewer !== null,
      limit,
    },
  };
  const now = deps.clock();
  let before = beforeAll;
  let prior: string | undefined;
  if (filter.cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, filter.cursor, now);
    if (!decoded.ok) {
      if (decoded.reason === 'expired') throw new KnowledgeStaleCursorError();
      throw new KnowledgeInvalidCursorError();
    }
    const [id, stamp] = decoded.after;
    if (
      decoded.epoch !== 1 ||
      decoded.after.length !== 2 ||
      typeof id !== 'string' ||
      routeOf(id) === null ||
      typeof stamp !== 'string' ||
      !/^[a-f0-9]{64}$/.test(stamp)
    )
      throw new KnowledgeInvalidCursorError();
    before = id;
    prior = stamp;
  }

  const { subjectId, releaseId } = filter;
  const filters = [...(subjectId ? [subjectId] : []), ...(releaseId ? [releaseId] : [])];
  if (filters.length && !(await visible(deps, filters, deadline))) {
    if (filter.id) throw new KnowledgeNotFoundError();
    return null;
  }
  return {
    viewer,
    before,
    async select<T extends { id: string }>(client: PoolClient, rows: T[], references: string[] = []) {
      const candidates = rows.slice(0, limit);
      // Always advance over the entire inspected window, including any withheld tail.
      const pivot = rows.length > limit ? candidates[limit - 1]!.id : null;
      if (!pivot && !prior) return { candidates, next: async () => null };
      const ids = [...new Set([...references, ...filters])];
      const stamp = await source(client, ids);
      if (prior && prior !== stamp) throw new KnowledgeStaleCursorError();
      if (!stamp) throw new KnowledgeNotFoundError();
      return {
        candidates,
        async next() {
          // The source transaction has closed while public disclosure was checked.
          const current = await withReadTransaction(deps.pool, (db) => source(db, ids), deadline);
          if (current !== stamp) throw new KnowledgeStaleCursorError();
          return pivot ? encodeListCursor(deps.tokens, binding, { epoch: 1, after: [pivot, stamp] }, now) : null;
        },
      };
    },
  };
}

export type BenchmarkWindow = NonNullable<Awaited<ReturnType<typeof benchmarkWindow>>>;
