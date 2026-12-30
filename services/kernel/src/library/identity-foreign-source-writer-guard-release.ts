import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { noEffect } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import { identityEpochAdmitted } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { withReadTransaction } from '../semantic/read.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
  withIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { WorkContext } from '../work/registry.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import { instrumentNativeCollectionWork } from './collection-native-work.ts';
import { workStepDeadline } from './collection-command-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import readGuard from './identity-foreign-source-writer-guard-read.sql';
import releaseGuard from './identity-foreign-source-writer-guard-release.sql';
import readTerminal from './identity-foreign-source-writer-guard-terminal.sql';
import { libraryIdentityCommand } from './identity-native-planner.ts';
import { bindLibraryIdentityPrepaidWork, libraryIdentityFootprint } from './identity-native-planner-work.ts';

type Mode = 'source' | 'erasure';
type State = 'absent' | 'waiting' | 'released';
type Guard = { present: boolean; binding: { job?: { jobId?: unknown; epoch?: unknown } } | null };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function costs() {
  return memoizedValue(costs, () =>
    new Map<string, readonly [number, number]>([
      [readGuard.sql, [4, 2256]],
      [readTerminal.sql, [6, 256]],
      [releaseGuard.sql, [10, 256]],
    ]),
  );
}

function footprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = costs().get(sql);
  if (!cost) return undefined;
  const [points, output] = cost;
  return {
    candidateKeys: 0,
    nativeRows: points,
    nativePoints: points,
    identityMetadataRows: 0,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + output,
    emptySeeks: points,
  };
}

async function one<R extends Guard | { outcome: string | null }>(
  pool: Pool,
  sql: string,
  values: unknown[],
  deadline: number,
): Promise<R | null> {
  return withReadTransaction(
    pool,
    async (tx) => {
      const { rows } = await tx.query<R>(sql, values);
      return rows.length === 1 ? rows[0]! : null;
    },
    deadline,
  );
}

/** Read the exact native Source guard, release its home, verify the monotone job result,
 * then reopen the original Source pair with an exact CAS. Missing proof preserves the guard.
 */
export async function releaseForeignLibrarySourceWriterGuard(
  context: Pick<WorkContext, 'pool' | 'env'>,
  accountId: string,
  mode: Mode,
): Promise<State> {
  const { pool, env } = context;
  const route = routeOf(accountId);
  if (route === null || isPrepaidIdentitySourceConsumerMaintenance(pool)) return 'waiting';
  const home = partitionOf(route);
  const collectionId = builtinCollectionId(accountId, { kind: 'everything' });
  const keys = [route, collectionId, route, accountId];
  const deadline = workStepDeadline();
  return withIdentitySourceConsumerMaintenance({ pool, env }, { deadline }, async (allowance) => {
    const work = identitySourceConsumerLibraryWork(pool, allowance.identityConsumerWork, allowance.deadline);
    if (!work) return 'waiting';
    bindLibraryIdentityPrepaidWork(pool, work, allowance.deadline);
    const read = <R extends Guard | { outcome: string | null }>(sql: string, values: unknown[]) =>
      instrumentNativeCollectionWork(
        pool,
        work,
        (sql, args) => footprint(sql, args) ?? libraryIdentityFootprint(sql, args, work),
        () => one<R>(pool, sql, values, deadline),
      );
    try {
      const guard = await read<Guard>(readGuard.sql, keys);
      if (!guard) return 'waiting';
      if (!guard.present) return 'absent';
      const { jobId, epoch } = guard.binding?.job ?? {};
      if (
        !guard.binding ||
        typeof jobId !== 'string' ||
        !uuid.test(jobId) ||
        typeof epoch !== 'string' ||
        !/^[1-9][0-9]{0,18}$/.test(epoch) ||
        BigInt(epoch) > 9223372036854775807n
      )
        return 'waiting';
      const jobRoute = routeOf(jobId);
      if (jobRoute === null || partitionOf(jobRoute) === home) return 'waiting';
      const jobHome = partitionOf(jobRoute);
      const terminal = await read<{ outcome: string | null }>(readTerminal.sql, [jobHome, jobId, epoch]);
      if (terminal?.outcome !== 'published' && terminal?.outcome !== 'cancelled') return 'waiting';
      return await libraryIdentityCommand<State>(
        pool,
        work,
        home,
        async (tx) => {
          const cleared = await tx.query(releaseGuard.sql, [...keys, json(guard.binding), mode === 'erasure']);
          if (cleared.rowCount === 0) return noEffect('waiting');
          if (cleared.rowCount !== 2) throw new Error('Incomplete native Library Source writer release');
          recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
          return {
            value: 'released',
            events: [identityEpochAdmitted({ jobId, epoch, partition: jobHome })],
          };
        },
        footprint,
      );
    } catch (error) {
      if (work.failure || classifyUnavailability(error)) return 'waiting';
      throw error;
    }
  });
}
