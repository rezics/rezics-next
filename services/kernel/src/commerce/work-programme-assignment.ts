import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { Pool } from 'pg';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { WorkProgrammeReader } from './work-buyout-delivery.ts';
import { sameWorkBuyoutRelease } from './work-buyout.ts';
import read from './work-programme-assignment-read.sql';

/** Native Work-home point observation of the exact assignment and its current publisher authority.
 * It neither issues rights, installs assignments, nor
 * replaces Content's independently current source and publication authority.
 */
export function createNativeWorkProgrammeReader(pool: Pool): WorkProgrammeReader {
  return async ({ binding: selected, bodyLanguage, time, deadline }) => {
    const binding = Object.freeze({ ...selected });
    const route = routeOf(binding.workId);
    if (
      route === null ||
      canonicalLanguageKey(bodyLanguage) !== bodyLanguage ||
      !sameWorkBuyoutRelease(binding, binding, binding)
    )
      return null;
    authoritativeTimeValue(time);
    requireAccessDeadline(deadline);
    try {
      const observed = await withBoundedReadOnlyTransaction(
        pool,
        deadline,
        async (client) => {
          await client.query(`SET LOCAL statement_timeout = '${Math.max(1, Math.floor(deadline - Date.now()))}ms'`);
          const partition = await readPartition(client, partitionOf(route));
          if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
            throw new ProblemError('partition_unavailable');
          // The complete assignment key and unique authority join are a maybe-one lookup.
          const row = await read.run(client, {
            route,
            work_id: binding.workId,
            programme_id: binding.programmeId,
            catalogue_id: binding.catalogueId,
            publication_revision_id: binding.publicationRevisionId,
            occurrence_id: binding.occurrenceId,
            body_language: bodyLanguage,
            target_post_id: binding.targetPostId,
            target_revision_id: binding.targetRevisionId,
            target_sha256: binding.targetSha256,
          });
          if (!row) return null;
          if (routeOf(row.assignmentId) !== route || !/^[1-9][0-9]*$/.test(row.revision))
            throw new ProblemError('dependency_unavailable');
          return Object.freeze({
            binding,
            bodyLanguage,
            assignmentVersion: JSON.stringify([partition.node, partition.epoch, row.assignmentId, row.revision]),
          });
        },
        {
          deadlineError: () => new AccessUnavailableError('deadline'),
          mapError(error) {
            throwAccessUnavailable(error);
            return error;
          },
          isUncertainSettledQueryError: () => true,
        },
      );
      authoritativeTimeValue(time);
      requireAccessDeadline(deadline);
      return observed;
    } catch (error) {
      throwAccessUnavailable(error);
      if (error instanceof ProblemError) throw error;
      throw new ProblemError('dependency_unavailable');
    }
  };
}
