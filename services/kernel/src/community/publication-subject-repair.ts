import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { Type, type Static } from 'typebox';
import { AccessUnavailableError, CommandUnavailableError } from '../access/unavailable.ts';
import { MAX_COMMAND_EVENTS } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { WriteState } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { isCommunityUuid } from './contract/index.ts';
import { deadlineClient } from './domain-ports.ts';
import {
  projectPublicationSubjectCandidate,
  PUBLICATION_SUBJECT_DECISION_TYPES,
  readPublicationSubjectDecision,
} from './publication-subject-candidate.ts';
import { publicationReplayEvents, type PublicationReplayRow } from './publication-subject-replay-window.ts';

const pageSize = 20;
const keySchema = Type.Object({
  route: Type.Integer(),
  realmId: Type.String(),
  subjectId: Type.String(),
});
export function PublicationSubjectRepairCursorSchema() {
  return memoizedValue(PublicationSubjectRepairCursorSchema, () =>
    Type.Object({
      partition: Type.Integer({ minimum: 0, maximum: PARTITIONS - 1 }),
      epoch: Type.Integer({ minimum: 1, maximum: 2147483647 }),
      node: Type.String(),
      generation: Type.String(),
      position: Type.String({ pattern: '^(0|[1-9][0-9]{0,18})$' }),
      after: Type.Union([keySchema, Type.Null()]),
    }),
  );
}
type Cursor = Static<ReturnType<typeof PublicationSubjectRepairCursorSchema>>;
type SlotKey = Static<typeof keySchema>;
type Home = Omit<Cursor, 'after'>;

async function readHome(client: AccessClient, partition: number): Promise<Home> {
  const { rows } = await client.query<Omit<Home, 'partition'> & { state: WriteState; movedTo: string | null }>(
    `SELECT p.node, p.epoch, p.position::text, a.generation, p.write_state AS state, p.moved_to AS "movedTo"
     FROM core.partition p
     JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
     WHERE p.partition_no=$1`,
    [partition],
  );
  const home = rows[0];
  if (!home) throw new AccessUnavailableError('contention');
  const { node, epoch, position, generation, state, movedTo } = home;
  if (state !== 'active') throw new CommandUnavailableError(state, partition, movedTo);
  return { partition, epoch, node, generation, position };
}

function requireOriginalHome(original: Home, current: Home) {
  if (
    original.partition !== current.partition ||
    original.epoch !== current.epoch ||
    original.node !== current.node ||
    original.generation !== current.generation ||
    BigInt(original.position) > BigInt(current.position)
  )
    throw new AccessUnavailableError('contention');
}

/** Capture the native source before running any maintenance writes. Save this cursor before a step. */
export async function beginPublicationSubjectRepair(pool: Pool, partition: number, deadline: number): Promise<Cursor> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid publication source partition');
  const home = await withBoundedReadOnlyTransaction(pool, deadline, (connection) =>
    readHome(deadlineClient(connection, deadline), partition),
  );
  return { ...home, after: null };
}

/** Repair one bounded page of historical Realm slots on their exact original Work homes.
 * A lost result can use the same saved cursor because slot projection is idempotent.
 */
export async function repairPublicationSubjectPage(pool: Pool, cursor: Cursor, deadline: number) {
  const { partition, generation, after } = cursor;
  const lower = partition * 16;
  const upper = lower + 15;
  if (
    !isCommunityUuid(generation) ||
    (after &&
      (after.route < lower ||
        after.route > upper ||
        routeOf(after.realmId) !== after.route ||
        routeOf(after.subjectId) === null))
  )
    throw new TypeError('Invalid publication repair cursor');

  const rows = await withBoundedReadOnlyTransaction(pool, deadline, async (connection) => {
    const client = deadlineClient(connection, deadline);
    requireOriginalHome(cursor, await readHome(client, partition));
    return (
      await client.query<SlotKey>(
        `SELECT route, realm_id AS "realmId", subject_id AS "subjectId"
         FROM community.publication_head
         WHERE route BETWEEN $1 AND $2 AND (route,realm_id,subject_id)>($3,$4::uuid,$5::uuid)
         ORDER BY route,realm_id,subject_id LIMIT 21`,
        [lower, upper, after?.route ?? lower - 1, after?.realmId ?? null, after?.subjectId ?? null],
      )
    ).rows;
  });

  // Each idempotent Work command runs after the source connection is released.
  const selected = rows.slice(0, pageSize);
  for (const { realmId, subjectId } of selected)
    await projectPublicationSubjectCandidate(pool, subjectId, realmId, deadline);

  const current = await withBoundedReadOnlyTransaction(pool, deadline, (connection) =>
    readHome(deadlineClient(connection, deadline), partition),
  );
  requireOriginalHome(cursor, current);
  return {
    examined: selected.length,
    next: rows.length > pageSize ? { ...cursor, after: selected.at(-1)! } : null,
  };
}

/** Replay one bounded window between the saved pre-walk and post-walk source observations.
 * The caller persists the returned frontier after every selected Work key has committed.
 */
export async function replayPublicationSubjectRepairWindow(
  pool: Pool,
  input: Readonly<{ start: Home; end: Home; after: bigint }>,
  deadline: number,
) {
  const { start, end, after } = input;
  const { partition, epoch } = start;
  requireOriginalHome(start, end);
  if (after < BigInt(start.position) || after > BigInt(end.position))
    throw new RangeError('Invalid publication replay frontier');
  const endPosition = BigInt(end.position);
  const through = after + 8n < endPosition ? after + 8n : endPosition;
  const events = await withBoundedReadOnlyTransaction(pool, deadline, async (connection) => {
    const client = deadlineClient(connection, deadline);
    requireOriginalHome(end, await readHome(client, partition));
    if (through === after) return [];
    const { rows } = await client.query<PublicationReplayRow>(
      `SELECT position::text, epoch, event_seq, event_count, id, type, subject,
              to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time,
              type=ANY($4::text[]) AS relevant,
              CASE WHEN type=ANY($4::text[]) AND payload_state='present'
                     AND pg_column_compression(data) IS NULL AND pg_column_size(data)<=4096
                   THEN data END AS data
       FROM core.outbox WHERE partition_no=$1 AND position>$2::bigint AND position<=$3::bigint
       ORDER BY core.outbox.position,event_seq LIMIT $5`,
      [partition, after.toString(), through.toString(), PUBLICATION_SUBJECT_DECISION_TYPES, 8 * MAX_COMMAND_EVENTS + 1],
    );
    return publicationReplayEvents(rows, { partition, epoch, after, through, maxEvents: MAX_COMMAND_EVENTS });
  });
  if (events === null) throw new AccessUnavailableError('contention');

  for (const event of events) {
    const { realmId, subjectId } = await readPublicationSubjectDecision(pool, event, deadline);
    await projectPublicationSubjectCandidate(pool, subjectId, realmId, deadline);
  }
  const current = await withBoundedReadOnlyTransaction(pool, deadline, (connection) =>
    readHome(deadlineClient(connection, deadline), partition),
  );
  requireOriginalHome(end, current);
  return { through, drained: through === endPosition };
}
