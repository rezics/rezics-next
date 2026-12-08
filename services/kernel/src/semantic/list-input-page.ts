import {
  anonymousSubjectObservationSql,
  type AnonymousSubjectReadObservation,
} from '../access/anonymous-subject-read.ts';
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
export type ListInputRow = {
  homes: NativeHome[] | null;
  headers: ListInputHeader[] | null;
  lineage: string | null;
  observation?: AnonymousSubjectReadObservation | null;
};
const withAccess = (text: string, deadline: string) => `WITH input AS MATERIALIZED (${text.trim().replace(/;$/, '')})
  SELECT input.*, CASE WHEN input.headers IS NOT NULL THEN
    ${anonymousSubjectObservationSql('$3::uuid[]::text[]', deadline)}
  END AS observation FROM input`;
const openingWithAccess = withAccess(opening.sql, '$4');
const guardedWithAccess = withAccess(guarded.sql, '$6');

export function prepareListInput(homes: number[], routes: number[], ids: string[], guard?: MappingGuard) {
  if (!homes.length || homes.length > 100 || routes.length !== ids.length || ids.length > 100) return;
  const values = guard
    ? [homes, routes, ids, JSON.stringify(guard.homes), JSON.stringify(guard.directories)]
    : [homes, routes, ids];
  if (guard && Buffer.byteLength(JSON.stringify(values)) > 65_536) return;
  return (databaseDeadline?: string) =>
    databaseDeadline
      ? {
          name: guard ? 'semantic_list_input_guarded_with_access_v1' : 'semantic_list_input_opening_with_access_v1',
          text: guard ? guardedWithAccess : openingWithAccess,
          values: [...values, databaseDeadline],
        }
      : {
          name: guard ? 'semantic_list_input_guarded_v2' : 'semantic_list_input_opening_v2',
          text: guard ? guarded.sql : opening.sql,
          values,
        };
}

export type BookListClosingInput = NonNullable<ReturnType<typeof prepareListInput>>;
export type ObservedBookListInput = Readonly<{
  input: BookListClosingInput;
  client: AccessClient;
  deadline: string;
  row: ListInputRow;
}>;

async function readInput(
  client: AccessClient,
  homes: number[],
  routes: number[],
  ids: string[],
  guard?: MappingGuard,
  databaseDeadline?: string,
  prefetched?: ListInputRow,
): Promise<InputPage> {
  const input = prefetched ? undefined : prepareListInput(homes, routes, ids, guard);
  if (input || prefetched) {
    const rows = prefetched ? [prefetched] : (await client.query<ListInputRow>(input!(databaseDeadline))).rows;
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
  prefetched?: ListInputRow,
) => readInput(client, homes, routes, ids, undefined, databaseDeadline, prefetched);
export const readGuardedListInput = (
  client: AccessClient,
  homes: number[],
  routes: number[],
  ids: string[],
  guard: MappingGuard,
  databaseDeadline?: string,
  prefetched?: ListInputRow,
) => readInput(client, homes, routes, ids, guard, databaseDeadline, prefetched);
