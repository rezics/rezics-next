import { memoizedValue } from '../../memoized.ts';
import { correlateSql } from '../../database/pg-parameters.ts';
import partition from '../../partition/read.sql';
import { partitionOf, routeOf } from '../../route/route.ts';
import type { ContextAccessPort } from '../context-access-port.ts';
import type { ContextRecord } from '../context.ts';
import custodian from '../context-read-creator.sql';
import context from '../read-context.sql';
import pending from '../read-relation-receiver-pending.sql';
import { relationRangeInputs } from '../relation-receiver-coverage.ts';

function statement(query: { sql: string; params: readonly string[] }) {
  return correlateSql(query, { route: '$1', context_id: '$2', partition_no: '$3', scopes: '$4' });
}

function contextStatements() {
  return memoizedValue(contextStatements, () => {
    // The custodian statement already joins the exact active, unfenced Account. Return the selected
    // id so an unroutable grant fails the same check as the separate Account lookup.
    const creator = `CASE WHEN c.kind='community' THEN (${statement(custodian)}) END AS creator`;
    const source = `FROM (${statement(context)}) c CROSS JOIN (${statement(partition)}) home`;
    const sql = `SELECT c.kind, c.defaults, ${creator}, EXISTS (${statement(pending)}) AS pending ${source}`;
    const fields = `c.id, c.kind, c.labels, c.settings_id, c.settings_release, c.defaults,
  home."partitionNo", home.epoch, home.position`;
    const selection = `SELECT ${fields} ${source}`;
    const subject = `SELECT ${fields}, ${creator} ${source}`;
    return { sql, selection, subject };
  });
}

/** Preserve the time of the custodian grant check after an explicit Access decision.
 * A holder snapshot with no such decision can select all three points together. */
export const readPageContext: NonNullable<ContextAccessPort['readPageContext']> = async (client, id, authorize) => {
  const route = routeOf(id);
  if (route === null) return null;
  const { selection, subject } = contextStatements();
  const {
    rows: [row],
  } = await client.query<{
    id: string;
    kind: ContextRecord['kind'];
    labels: ContextRecord['labels'];
    settings_id: string | null;
    settings_release: string | null;
    defaults: ContextRecord['defaults'];
    partitionNo: number;
    epoch: number;
    position: string;
    creator?: string | null;
  }>({
    name: authorize ? 'semantic_selected_page_context_v1' : 'semantic_subject_page_context_v1',
    text: authorize ? selection : subject,
    values: [route, id, partitionOf(route)],
  });
  if (!row || (authorize && !(await authorize(client)))) return null;
  if (row.kind === 'community') {
    const owner = authorize ? (await custodian.run(client, { route, context_id: id }))?.accountId : row.creator;
    if (!owner || routeOf(owner) === null) return null;
  }
  return {
    context: {
      id: row.id,
      kind: row.kind,
      labels: row.labels,
      settings: row.settings_id === null ? null : { id: row.settings_id, release: row.settings_release! },
      defaults: row.defaults,
    },
    component: { partition: row.partitionNo, epoch: row.epoch, position: BigInt(row.position) },
  };
};

/** Called on each relation snapshot independently. Only the authorized caller may expose pending work. */
export const readRelationContext: NonNullable<ContextAccessPort['readRelationContext']> = async (client, id, range) => {
  const route = routeOf(id);
  if (route === null) return null;
  const {
    rows: [row],
  } = await client.query<{
    kind: string;
    defaults: Record<string, 'inherit' | 'suppress'>;
    creator: string | null;
    pending: boolean;
  }>({
    name: 'semantic_relation_context_snapshot_v1',
    text: contextStatements().sql,
    values: [route, id, partitionOf(route), JSON.stringify(relationRangeInputs([range]))],
  });
  if (!row || (row.kind === 'community' && (!row.creator || routeOf(row.creator) === null))) return null;
  return { defaults: row.defaults, pending: row.pending };
};
