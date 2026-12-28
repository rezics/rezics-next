import { isReadingWarnings, type ReadingSignals } from '@rezics/operations/reading-signals';
import type { Pool } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import { isReadingCreator } from './reading-creator.ts';
import { readReadingTotals } from './reading-totals.ts';
import declaration from './reading-declaration-get.sql';
import source from './reading-declaration-source.sql';
import apply from './reading-declaration-apply.sql';

export type SignalDependencies = { pool: Pool; access: Access; routeKey: Uint8Array };

export async function readingSubject(deps: SignalDependencies, actor: Actor, subjectId: string, deadline: number) {
  if (routeOf(subjectId) === null) return null;
  const observation = await readCurrentSubjectSummaries({ ...deps, actor, deadline }, [subjectId]);
  const book = observation.summaries.get(subjectId);
  if (book?.id !== subjectId || (book.type !== 'schema:Book' && book.type !== 'bf:Instance')) return null;
  return observation;
}

/** Source log order resolves edits within a home. Concurrent homes use UUIDv7 order. */
export async function selectReadingDeclaration(
  pool: Pool,
  subjectId: string,
  revision: string,
  epoch: number,
  position: string,
) {
  const route = requireRoute(subjectId);
  const sourcePartition = partitionOf(requireRoute(revision));
  const deadline = workStepDeadline();
  if (!(await loadDeclaration(pool, subjectId, revision, deadline))) return;
  await runCommand(pool, { maintenance: true, partition: partitionOf(route), deadline }, async (tx) => {
    const updated = await nativeSourceQuery(tx, apply, {
      route,
      subject_id: subjectId,
      revision,
      source_partition: sourcePartition,
      source_epoch: epoch,
      source_position: position,
    });
    if (!updated) return noEffect(null);
    return {
      value: null,
      events: [{ type: 'com.rezics.library.reading-totals.applied.v1', subject: subjectId, data: { subjectId } }],
    };
  });
}

async function loadDeclaration(pool: Pool, subjectId: string, revision: string, deadline: number) {
  const route = requireRoute(revision);
  return withReadTransaction(
    pool,
    async (client) => {
      await partitionReadClient(client, partitionOf(route));
      return nativeSourceQuery(client, source, { route, subject_id: subjectId, revision });
    },
    deadline,
  );
}

async function readDeclaration(deps: SignalDependencies, subjectId: string, revision: string, deadline: number) {
  const load = () => loadDeclaration(deps.pool, subjectId, revision, deadline);
  const row = await load();
  if (!row?.creator_credit_id) return null;
  if (!isReadingWarnings(row.warnings)) throw new ProblemError('dependency_unavailable');
  if (!(await isReadingCreator(deps, row.account_id, subjectId, row.creator_credit_id, deadline))) return null;
  // Withdrawal, replacement and account erasure invalidate the pointer synchronously.
  return (await load()) ? { warnings: row.warnings } : null;
}

export async function readReadingSignals(
  deps: SignalDependencies,
  actor: Actor,
  subjectId: string,
  deadline: number,
): Promise<ReadingSignals> {
  const observed = await readingSubject(deps, actor, subjectId, deadline);
  if (!observed) throw new ProblemError('not_found');
  const route = requireRoute(subjectId);
  const { totals, pointer } = await withReadTransaction(
    deps.pool,
    async (client) => {
      await partitionReadClient(client, partitionOf(route));
      const totals = await readReadingTotals(client, subjectId);
      const pointer = await nativeSourceQuery(client, declaration, { route, subject_id: subjectId });
      return { totals, pointer };
    },
    deadline,
  );
  const creator = pointer ? await readDeclaration(deps, subjectId, pointer.revision, deadline) : null;
  await observed.verify();
  return { ...totals, creator };
}
