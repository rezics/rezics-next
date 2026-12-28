import { memoizedValue } from '../memoized.ts';
import type { AnonymousSubjectReadObservation } from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import type { AccessClient } from '../request/access.ts';
import {
  readGuardedListHomes,
  readListHomesWithRevision,
  type ListHome,
  type MappingGuard,
} from './list-presentation-identity.ts';
import opening from './list-input-opening.sql';
import guarded from './list-input-guarded.sql';

export type ListInputHeader = {
  id: string;
  type: string;
  visibility: string;
  security: string;
  release: string | null;
  revision: number | null;
  source_epoch: number | null;
  source_position: string | null;
  redirect: string | null;
  account: string | null;
};

type NativeHome = Omit<ListHome, 'position'> & { position: string; same?: boolean };
type InputPage = {
  homes: readonly ListHome[];
  headers: ListInputHeader[] | undefined;
  same: boolean;
  lineage: string | null;
  observation?: AnonymousSubjectReadObservation;
};
const withAccess = (text: string, deadline: string) => `WITH input AS MATERIALIZED (${text.trim().replace(/;$/, '')})
  SELECT input.*, CASE WHEN input.headers IS NOT NULL THEN
    ${anonymousSubjectObservationSql('$3::uuid[]::text[]', deadline)}
  END AS observation FROM input`;
function openingWithAccess() {
  return memoizedValue(openingWithAccess, () => withAccess(opening.sql, '$4'));
}
function guardedWithAccess() {
  return memoizedValue(guardedWithAccess, () => withAccess(guarded.sql, '$6'));
}

async function readInput(
  client: AccessClient,
  homes: number[],
  routes: number[],
  ids: string[],
  guard?: MappingGuard,
  databaseDeadline?: string,
): Promise<InputPage> {
  if (homes.length && homes.length <= 100 && routes.length === ids.length && ids.length <= 100) {
    const values = guard
      ? [homes, routes, ids, JSON.stringify(guard.homes), JSON.stringify(guard.directories)]
      : [homes, routes, ids];
    if (guard && Buffer.byteLength(JSON.stringify(values)) > 65_536) {
      const original = await readGuardedListHomes(client, homes, guard);
      return { homes: original.rows, headers: undefined, same: original.same, lineage: original.lineage };
    }
    const { rows } = await client.query<{
      homes: NativeHome[] | null;
      headers: ListInputHeader[] | null;
      lineage: string | null;
      observation?: AnonymousSubjectReadObservation | null;
    }>(
      databaseDeadline
        ? {
            name: guard ? 'semantic_list_input_guarded_with_access_v1' : 'semantic_list_input_opening_with_access_v1',
            text: guard ? guardedWithAccess() : openingWithAccess(),
            values: [...values, databaseDeadline],
          }
        : {
            name: guard ? 'semantic_list_input_guarded_v2' : 'semantic_list_input_opening_v2',
            text: guard ? guarded.sql : opening.sql,
            values,
          },
    );
    const page = rows[0];
    if (rows.length === 1 && Array.isArray(page?.homes)) {
      const partitions = page.homes.map((row) => ({ ...row, position: BigInt(row.position) }));
      // The list comparator also observes JS key order when one visit takes the stock reader.
      const headers = page.headers?.map((h) => ({
        id: h.id,
        type: h.type,
        visibility: h.visibility,
        security: h.security,
        release: h.release,
        revision: h.revision,
        source_epoch: h.source_epoch,
        source_position: h.source_position,
        redirect: h.redirect,
        account: h.account,
      }));
      return {
        homes: partitions,
        headers,
        same: page.homes[0]?.same === true,
        lineage: page.lineage,
        ...(page.observation && { observation: page.observation }),
      };
    }
  }
  if (guard) {
    const original = await readGuardedListHomes(client, homes, guard);
    return { homes: original.rows, headers: undefined, same: original.same, lineage: original.lineage };
  }
  return { homes: await readListHomesWithRevision(client, homes), headers: undefined, same: false, lineage: null };
}
export const readOpeningListInput = (
  client: AccessClient,
  homes: number[],
  routes: number[],
  ids: string[],
  databaseDeadline?: string,
) => readInput(client, homes, routes, ids, undefined, databaseDeadline);
export const readGuardedListInput = (
  client: AccessClient,
  homes: number[],
  routes: number[],
  ids: string[],
  guard: MappingGuard,
  databaseDeadline?: string,
) => readInput(client, homes, routes, ids, guard, databaseDeadline);
