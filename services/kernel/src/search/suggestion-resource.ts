import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import {
  admitCollectionFilter,
  FilterError,
  type CollectionFilter,
  type DiscoveryFilterDocument,
  type FilterRelease,
} from '@rezics/filter';
import type { KernelClock } from '../clock.ts';
import { mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import type { SearchLibraryScopePort } from './library-scope-port.ts';
import { createSearchScopeForService, type SearchService } from './service-scope.ts';
import { createSearchScopeOrder } from './service-scope-order.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import type { WorkReceipt } from './scope-execution.ts';
import { zeroScopeWork, type ScopeWork } from './scope-work.ts';

function notReady(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

export function suggestionCollection(collection: CollectionFilter, release: FilterRelease) {
  try {
    return admitCollectionFilter(collection.filter, release);
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code })),
      });
    throw error;
  }
}

export type SuggestionResource = {
  basis: unknown;
  individualMembership?: true;
  revalidate?(): Promise<void>;
  evaluate(ids: readonly string[]): Promise<readonly boolean[]>;
};

function collectionFailure(error: unknown): never {
  if (
    (error instanceof SearchOperationError || error instanceof ProblemError) &&
    error.code === 'dependency_unavailable'
  )
    notReady();
  if (error instanceof ProblemError && (error.code === 'stale_cursor' || error.code === 'invalid_cursor'))
    throw new ProblemError('search_restart_required');
  throw error;
}

/** Use the identical owner, authenticated reader and bounded work for admission, refill and closure.
 * A missing resource stays concealed. No positive or negative membership survives the current request.
 */
export async function prepareSuggestionResource(options: {
  service: SearchService;
  pool: Pool;
  clock: KernelClock;
  library?: SearchLibraryScopePort;
  reader: LeafOptions;
  work: ScopeWork;
  release: string;
  windowSize: number;
  realm?: DiscoveryFilterDocument;
  collectionId?: string;
}): Promise<SuggestionResource> {
  const { reader, work, pool, clock, library, collectionId } = options;
  if (!reader.actor) notReady();
  if (options.realm) {
    const { realm } = createSearchScopeForService(options.service, reader);
    const prepared = await realm.prepare(options.realm, work.remaining(), options.release);
    work.native(prepared.work);
    const { scope } = prepared;
    return {
      basis: scope.basis,
      async evaluate(ids) {
        const evaluation = await realm.evaluate(scope, ids, work.remaining());
        work.native(evaluation.work);
        if (
          evaluation.basis !== scope.basis ||
          evaluation.values.length !== ids.length ||
          evaluation.values.includes('not_proven')
        )
          notReady();
        return evaluation.values.map((value) => value === true);
      },
    };
  }
  if (!library || !collectionId) notReady();
  const actor = reader.actor;
  // A small shelf needs only two complete Library observations, including every original,
  // terminal and access decision. The second must agree after hydration, even on an empty page.
  try {
    const members = await library.source.readComplete({
      pool,
      clock,
      access: reader.access,
      actor,
      collectionId,
      deadline: reader.deadline,
      limit: options.windowSize,
      allowance: work.remaining(),
    });
    work.native(members.work);
    if (members.expanded || members.subjectIds.length >= options.windowSize) notReady();
    const ids = new Set(members.subjectIds);
    return {
      basis: members.digest,
      async evaluate(candidates) {
        return candidates.map((id) => ids.has(id));
      },
      async revalidate() {
        try {
          work.native(await members.revalidate(work.remaining()));
        } catch (error) {
          collectionFailure(error);
        }
      },
    };
  } catch (error) {
    // Only a paid refusal of the complete-read shape may select the point reader.
    if (!(error instanceof ProblemError && error.code === 'unsupported_query' && 'work' in error && error.work))
      collectionFailure(error);
    work.native(error.work as WorkReceipt);
  }
  // A new read time and admission are required even for an empty window and after hydration.
  const evaluate = async (ids: readonly string[]) => {
    work.consume({ ...zeroScopeWork(), statements: 1, nativeRows: 1, nativePoints: 1, bytes: 256 });
    const nativeT = await withBoundedReadConnection(pool, reader.deadline, (client) => mintReadTime(client, clock), {
      deadlineError: () => new ProblemError('deadline_exceeded'),
    });
    try {
      const order = createSearchScopeOrder({ pool, clock, library, options: { ...reader, actor, nativeT } });
      const prepared = await order.prepareCollection(collectionId, work.remaining());
      work.native(prepared.work);
      const values: boolean[] = [];
      for (const id of ids) {
        const membership = await order.contains(prepared.collection, id, work.remaining());
        work.native(membership.work);
        if (membership.subjectId !== id || membership.result === 'not_proven') notReady();
        values.push(membership.result);
      }
      return { basis: prepared.collection.observation, values };
    } catch (error) {
      collectionFailure(error);
    } finally {
      releaseOperationalTime(nativeT);
    }
  };
  const { basis } = await evaluate([]);
  return {
    basis,
    individualMembership: true,
    async evaluate(ids) {
      const current = await evaluate(ids);
      if (!isDeepStrictEqual(current.basis, basis)) throw new ProblemError('search_restart_required');
      return current.values;
    },
  };
}
