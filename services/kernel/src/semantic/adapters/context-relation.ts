import partition from '../../partition/read.sql';
import { partitionOf, routeOf } from '../../route/route.ts';
import type { ContextAccessPort } from '../context-access-port.ts';
import custodian from '../context-read-creator.sql';
import context from '../read-context.sql';
import pending from '../read-relation-receiver-pending.sql';
import { relationRangeInputs } from '../relation-receiver-coverage.ts';

function statement(query: { sql: string; params: readonly string[] }) {
  const inputs = ['route', 'context_id', 'partition_no', 'scopes'];
  const sql = query.sql.trim().replace(/;$/, '');
  return sql.replace(/\$(\d+)\b/g, (_, number: string) => {
    const index = inputs.indexOf(query.params[Number(number) - 1]!);
    if (index < 0) throw new TypeError('Unknown Context relation input');
    return '$' + (index + 1);
  });
}

// The custodian statement already joins the exact active, unfenced Account. Return the selected
// id so an unroutable grant fails the same check as the separate Account lookup.
const sql = `SELECT c.kind, c.defaults,
    CASE WHEN c.kind='community' THEN (${statement(custodian)}) END AS creator,
    EXISTS (${statement(pending)}) AS pending
  FROM (${statement(context)}) c CROSS JOIN (${statement(partition)}) home`;

/** Called on each relation snapshot independently. Only the authorized caller may expose pending work. */
export const readRelationContext: NonNullable<ContextAccessPort['readRelationContext']> = async (client, id, range) => {
  const route = routeOf(id);
  if (route === null) return null;
  const { rows: [row] } = await client.query<{
    kind: string;
    defaults: Record<string, 'inherit' | 'suppress'>;
    creator: string | null;
    pending: boolean;
  }>({
    name: 'semantic_relation_context_snapshot_v1',
    text: sql,
    values: [route, id, partitionOf(route), JSON.stringify(relationRangeInputs([range]))],
  });
  if (!row || (row.kind === 'community' && (!row.creator || routeOf(row.creator) === null))) return null;
  return { defaults: row.defaults, pending: row.pending };
};
