import { memoizedValue } from '../memoized.ts';
import type { PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { ProblemError } from '../http/problem-error.ts';
import { FIGURE_KEY_LIMIT, figureKeys, type FigureRow } from './realm-rank-figures.ts';
import type { SelectionEvidence } from './realm-rank-observation.ts';
import statement from './realm-rank-figures.sql';

type Keys = ReturnType<typeof figureKeys>;

// A dense tail can produce three keys per occupied home. Carry at most four
// existing 256-key reads in one request, below 48 KiB of key operands. Each
// lateral invocation retains the exact routed projection and its own homes.
const FIGURE_PACKETS = 4;
function packetQuery() {
  return memoizedValue(
    packetQuery,
    () => `SELECT k.packet::integer, proof.*
  FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS k(ids, routes, packet)
  CROSS JOIN LATERAL (${correlateSql(statement, {
    subject_ids: "string_to_array(k.ids, ',')",
    routes: "string_to_array(k.routes, ',')",
    question_id: '$3',
    population_id: '$4',
  })}) proof`,
  );
}

const unavailable = () => new ProblemError('index_not_ready');

/** Pack only keys already validated by figureKeys. The caller rechecks each
 * exact packet against its own IDs, positions, selected prior and coverage. */
export async function readRankFigures(
  client: PoolClient,
  first: Keys,
  more: readonly Keys[] = [],
): Promise<FigureRow[]> {
  if (!more.length) return (await client.query<FigureRow>(statement.sql, nativeQueryValues(statement, first))).rows;
  const packets = [first, ...more];
  if (
    packets.length > FIGURE_PACKETS ||
    packets.some(
      (part) =>
        part.population_id !== first.population_id ||
        part.question_id !== first.question_id ||
        !part.subject_ids.length ||
        part.subject_ids.length > FIGURE_KEY_LIMIT ||
        part.routes.length !== part.subject_ids.length,
    )
  )
    throw unavailable();
  const { rows } = await client.query<FigureRow & { packet: number }>(packetQuery(), [
    packets.map(({ subject_ids }) => subject_ids.join(',')),
    packets.map(({ routes }) => routes.join(',')),
    first.question_id,
    first.population_id,
  ]);
  // SQL may reorder even entire groups. Preserve the input packet boundary so
  // a missing row cannot be replaced by a key from a neighbouring home.
  const groups = packets.map(() => [] as FigureRow[]);
  for (const row of rows) {
    const group = groups[row.packet - 1];
    if (!Number.isInteger(row.packet) || !group) throw unavailable();
    group.push(row);
  }
  if (groups.some((group, i) => group.length !== packets[i]!.subject_ids.length)) throw unavailable();
  return groups.flat();
}

export type Figures = (client: PoolClient, keys: Keys, more?: readonly Keys[]) => Promise<readonly FigureRow[]>;

export async function* figurePackets(
  client: PoolClient,
  scope: SelectionEvidence,
  ids: readonly string[],
  read: Figures,
) {
  const width = FIGURE_KEY_LIMIT * FIGURE_PACKETS;
  for (let start = 0; start < ids.length; start += width) {
    const packets: Keys[] = [];
    const end = Math.min(start + width, ids.length);
    for (let i = start; i < end; i += FIGURE_KEY_LIMIT) {
      packets.push(
        figureKeys({
          realmId: scope.populationId,
          questionId: scope.question.id,
          subjectIds: ids.slice(i, i + FIGURE_KEY_LIMIT),
        }),
      );
    }
    const groups = await read(client, packets[0]!, packets.slice(1));
    if (groups.length !== end - start) throw unavailable();
    for (const [i, keys] of packets.entries()) {
      yield { keys, rows: groups.slice(i * FIGURE_KEY_LIMIT, (i + 1) * FIGURE_KEY_LIMIT) };
    }
  }
}
