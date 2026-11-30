import type { Pool } from 'pg';
import { readAccount } from '../access/account-data.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import lookup from './work-buyout-buyer-current.sql';
import {
  decodeWorkBuyoutTerms,
  workBuyoutAcquisitionKey,
  type WorkBuyoutScope,
  type WorkBuyoutTerms,
} from './work-buyout.ts';

export type WorkBuyoutObservation = Readonly<{ entitlementId: string; revision: number; terms: WorkBuyoutTerms }>;

/** Native buyer-home observation only. It has no permission or publication authority. */
export async function readCurrentWorkBuyout(
  pool: Pool,
  input: Readonly<{
    buyerAccountId: string;
    scope: WorkBuyoutScope;
    time: AuthoritativeTime;
    deadline: number;
    authnEpoch?: number;
  }>,
): Promise<WorkBuyoutObservation | null> {
  const { buyerAccountId, scope, time, deadline, authnEpoch } = input;
  const binding = workBuyoutAcquisitionKey(scope);
  const route = routeOf(buyerAccountId);
  if (route === null || !Number.isFinite(deadline)) throw new TypeError('Invalid Work buyer observation');
  if (authnEpoch !== undefined && (!Number.isSafeInteger(authnEpoch) || authnEpoch < 1))
    throw new TypeError('Invalid Work buyer authentication epoch');
  const at = Date.parse(authoritativeTimeValue(time));
  requireAccessDeadline(deadline);
  try {
    const result = await withBoundedReadOnlyTransaction(
      pool,
      deadline,
      async (client) => {
        await client.query(`SET LOCAL statement_timeout = '${Math.max(1, Math.floor(deadline - Date.now()))}ms'`);
        const partition = await readPartition(client, partitionOf(route));
        if (!partition || partition.writeState !== 'active') throw new ProblemError('partition_unavailable');
        const account = await readAccount(client, route, buyerAccountId);
        if (
          !account ||
          account.accountId !== buyerAccountId ||
          account.route !== route ||
          account.state !== 'active' ||
          account.fenced ||
          account.minimumAuthnEpoch < 1n ||
          account.createdAt === null ||
          !Number.isFinite(account.createdAt) ||
          account.createdAt > at
        )
          throw new ProblemError('dependency_unavailable');
        if (authnEpoch !== undefined && BigInt(authnEpoch) < account.minimumAuthnEpoch) return null;
        const rows = await lookup.run(client, {
          route,
          account_id: buyerAccountId,
          work_id: scope.workId,
          programme_id: scope.programmeId,
        });
        if (rows.length > 1) throw new ProblemError('dependency_unavailable');
        const row = rows[0];
        if (!row) return null;
        const terms = decodeWorkBuyoutTerms(row.terms);
        if (
          routeOf(row.id) !== route ||
          !Number.isSafeInteger(row.revision) ||
          row.revision < 1 ||
          workBuyoutAcquisitionKey(terms) !== binding ||
          !Number.isFinite(Date.parse(row.grantedAt)) ||
          Date.parse(row.grantedAt) > at
        )
          throw new ProblemError('dependency_unavailable');
        return Object.freeze({ entitlementId: row.id, revision: row.revision, terms });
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
    return result;
  } catch (error) {
    throwAccessUnavailable(error);
    if (error instanceof ProblemError) throw error;
    throw new ProblemError('dependency_unavailable');
  }
}
