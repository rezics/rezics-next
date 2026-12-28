import type { Pool } from 'pg';
import {
  rollbackTransaction,
  withBoundedReadConnection,
  withBoundedReadOnlyTransaction,
  withConnection,
} from '../database/pool.ts';
import { deadlineClient, within } from './access-port.ts';

export const MODERATION_DIRECTORY_BOOTSTRAP_PAGE = 64;
export const MODERATION_DIRECTORY_RAW_PAGE = 20;
const zero = '00000000-0000-0000-0000-000000000000';
export type ModerationDirectoryReference = Readonly<{
  route: number;
  boardId: string;
  realmId: string | null;
}>;
export type ModerationDirectoryCoverage = Readonly<{
  generation: string;
  complete: boolean;
}>;
type Install = ModerationDirectoryCoverage & {
  cut_route: number;
  cut_id: string;
  after_route: number;
  after_id: string;
};

/** Only maintenance advances this durable finite-cut cursor. A transaction locks
 * installation before source rows, matching the live registration writer. Replay
 * inserts exact current references; removed/replaced rows cannot be resurrected.
 * No request invokes this function and no foreign history is read or repaired.
 */
export async function maintainModerationDirectoryPage(pool: Pool, deadline = Date.now() + 30_000) {
  return within(deadline, () =>
    withConnection(pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      try {
        await client.query('BEGIN');
        const install = (
          await client.query<Install>(`SELECT generation::text,complete,cut_route,cut_id,after_route,after_id
            FROM content.moderation_directory_install WHERE singleton FOR UPDATE`)
        ).rows[0];
        if (!install) {
          await client.query('COMMIT');
          return { state: 'unavailable' as const, examined: 0 };
        }
        if (install.complete) {
          await client.query('COMMIT');
          return { state: 'complete' as const, examined: 0 };
        }
        const rows = (
          await client.query<{
            route: number;
            board_id: string;
            realm_id: string | null;
          }>(
            `SELECT route,board_id,realm_id FROM content.publication_policy
             WHERE purpose='discussion' AND ROW(route,board_id)>ROW($1::integer,$2::uuid)
               AND ROW(route,board_id)<=ROW($3::integer,$4::uuid)
             ORDER BY route,board_id LIMIT $5`,
            [
              install.after_route,
              install.after_id,
              install.cut_route,
              install.cut_id,
              MODERATION_DIRECTORY_BOOTSTRAP_PAGE,
            ],
          )
        ).rows;
        // The source and receiving table share this native Content home. Locking
        // installation excludes concurrent registration mutations until commit.
        for (const row of rows)
          await client.query(
            `INSERT INTO content.moderation_directory_reference(route,board_id,realm_id)
             VALUES($1,$2,$3) ON CONFLICT(route,board_id) DO UPDATE SET realm_id=EXCLUDED.realm_id`,
            [row.route, row.board_id, row.realm_id],
          );
        const last = rows.at(-1);
        const complete = rows.length < MODERATION_DIRECTORY_BOOTSTRAP_PAGE;
        await client.query(
          `UPDATE content.moderation_directory_install SET
             after_route=$1,after_id=$2,complete=$3,generation=generation+1 WHERE singleton`,
          [last?.route ?? install.after_route, last?.board_id ?? install.after_id, complete],
        );
        await client.query('COMMIT');
        return {
          state: complete ? ('complete' as const) : ('progress' as const),
          examined: rows.length,
        };
      } catch (error) {
        await rollbackTransaction(connection);
        throw error;
      }
    }),
  );
}

/** One released snapshot. LIMIT bounds the index range before any foreign work.
 * Realm filtering uses its own leading-key index; pages never refill denials.
 */
export async function readModerationDirectoryReferences(
  pool: Pool,
  input: Readonly<{
    realmId?: string;
    after?: readonly [number, string];
    limit: number;
    deadline: number;
  }>,
): Promise<
  Readonly<{
    coverage: ModerationDirectoryCoverage | null;
    references: readonly ModerationDirectoryReference[];
  }>
> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > MODERATION_DIRECTORY_RAW_PAGE)
    throw new RangeError('Invalid moderation candidate budget');
  return withBoundedReadOnlyTransaction(pool, input.deadline, async (client) => {
    const coverage = await readModerationDirectoryCoverage(client);
    const references = !coverage?.complete
      ? []
      : (
          await client.query<ModerationDirectoryReference>(
            `SELECT r.route,r.board_id AS "boardId",r.realm_id AS "realmId"
             FROM content.moderation_directory_reference r
             JOIN content.publication_policy p ON p.route=r.route AND p.board_id=r.board_id AND p.purpose='discussion'
             WHERE ${input.realmId === undefined ? '' : 'r.realm_id=$4::uuid AND '}
               ROW(r.route,r.board_id)>ROW($1::integer,$2::uuid)
             ORDER BY r.route,r.board_id LIMIT $3`,
            [
              input.after?.[0] ?? -1,
              input.after?.[1] ?? zero,
              input.limit,
              ...(input.realmId === undefined ? [] : [input.realmId]),
            ],
          )
        ).rows;
    return { coverage, references };
  });
}

/** Request-local coverage observation uses the same bounded checkout as the raw page. */
export async function observeModerationDirectoryCoverage(pool: Pool, deadline: number) {
  return withBoundedReadConnection(pool, deadline, (client) => readModerationDirectoryCoverage(client));
}

export async function readModerationDirectoryCoverage(
  client: Pick<Pool, 'query'>,
): Promise<ModerationDirectoryCoverage | null> {
  return (
    (
      await client.query<ModerationDirectoryCoverage>(
        'SELECT generation::text,complete FROM content.moderation_directory_install WHERE singleton',
      )
    ).rows[0] ?? null
  );
}
