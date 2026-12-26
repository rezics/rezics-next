import type { BenchmarkQuery } from '@rezics/document/benchmarks';
import type { PoolClient } from 'pg';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import type { Actor } from '../../request/access.ts';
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
import { beforeAll, digest } from './model.ts';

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
  deps: Pick<KnowledgeDependencies, 'pool' | 'clock' | 'tokens'>,
  actor: Actor,
  viewer: string | null,
  filter: BenchmarkQuery,
  deadline: number,
) {
  const limit = filter.id ? 16 : 12;
  const binding: ListCursorBinding = {
    route: 'GET /v1/benchmarks',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: {
      list: filter.view ?? (filter.id ? 'entries' : 'versions'),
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

  return {
    before,
    async select<T extends { id: string }>(client: PoolClient, rows: T[], versionSubjects: string[] = []) {
      const candidates = rows.slice(0, limit);
      // Always advance over the entire inspected window, including any withheld tail.
      const pivot = rows.length > limit ? candidates[limit - 1]!.id : null;
      if (!pivot && !prior) return { candidates, next: async () => null };
      const ids = [
        ...new Set([
          ...versionSubjects,
          ...(filter.subjectId ? [filter.subjectId] : []),
          ...(filter.releaseId ? [filter.releaseId] : []),
        ]),
      ];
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

export type BenchmarkWindow = Awaited<ReturnType<typeof benchmarkWindow>>;
