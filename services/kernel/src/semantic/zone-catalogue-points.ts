import type { PoolClient, QueryResultRow } from 'pg';
import { EMPTY_ACCESS_WORK, type AccessWork } from '../access/work.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { sourceBytes, type LeafNativeWork } from './scope-leaf-selection.ts';
import anchor from './scope-leaf-selection-anchor.sql';
import candidate from './scope-leaf-selection-candidate.sql';
import membership from './scope-leaf-selection-membership.sql';
import pairCompact from './scope-leaf-selection-pair-compact.sql';
import pairWitness from './scope-leaf-selection-pair-witness.sql';
import privacy from './scope-leaf-selection-privacy.sql';
import provenance from './scope-leaf-selection-provenance.sql';
import slot from './scope-leaf-selection-slot.sql';

type PointWork = Pick<LeafNativeWork, 'accounting'>;
export type CataloguePair = { route: number; subject: string; property: string; target: string };
export type CatalogueHit = CataloguePair & { slot: string; candidate: string; more: boolean };
type Header = {
  id: string;
  active: boolean;
  visibility: string | null;
  redirect: string | null;
  type: string | null;
  revision: number | null;
  current_release: string | null;
};

// Compose only closed native point statements. Every substitution is a column or a literal
// owned here. All caller data goes through a single bound JSON parameter.
function subjectQuery() {
  return `SELECT k.id, p.write_state='active' AS active, s.*
    FROM jsonb_to_recordset($1::jsonb) AS k(id uuid, route integer, home integer)
    LEFT JOIN core.partition p ON p.partition_no=k.home
    LEFT JOIN LATERAL (${correlateSql(anchor, { route: 'k.route', subject_id: 'k.id', max_bytes: '512' })}) s ON true`;
}

// One possible witness and one lookahead per domain. Empty means that both native
// seeks completed. A rejected witness can never certify absence past a lookahead.
function pairQuery() {
  function probe(statement: typeof pairCompact | typeof pairWitness, start: string) {
    const operands = { route: 'k.route', subject_id: 'k.subject', property: 'k.property', value: 'k.target' };
    const first = correlateSql(statement, { ...operands, after: start, has_after: 'false' });
    const second = correlateSql(statement, { ...operands, after: 'first_hit.after', has_after: 'true' });
    return `SELECT first_hit.slot_id, first_hit.candidate_id, EXISTS (${second}) AS more FROM (${first}) first_hit`;
  }
  return `SELECT k.*, raw.slot_id AS slot, raw.candidate_id AS candidate, raw.more
    FROM jsonb_to_recordset($1::jsonb) AS k(route integer, subject uuid, property text, target text)
    CROSS JOIN LATERAL (
      (${probe(pairCompact, '0')}) UNION ALL
      (${probe(pairWitness, "'00000000-0000-0000-0000-000000000000'")})
    ) raw`;
}

type Selection = CatalogueHit & {
  expanded: boolean | null;
  operation: string | null;
  head: string | null;
  selected: unknown;
  concealed: boolean;
  property_matches: boolean | null;
  body: unknown;
  release: string | null;
  revision: number | null;
  source: unknown;
  source_bytes: number | null;
};

function selectionQuery() {
  const at = { route: 'k.route', subject_id: 'k.subject', candidate_id: 'k.candidate', slot_id: 'k.slot' };
  const recorded = correlateSql(provenance, {
    routes: 'ARRAY[k.route]',
    subjects: 'ARRAY[k.subject]',
    candidates: 'ARRAY[k.candidate]',
    slots: 'ARRAY[k.slot]',
    max_bytes: '2048',
  });
  return `SELECT k.*, h.operation AS head, m.selected, p.concealed, c.body, c.operation, c.expanded, c.release,
             c.property = k.property AND c.slot_id::uuid = k.slot AS property_matches,
             r.revision, r.source, r.source_bytes
    FROM jsonb_to_recordset($1::jsonb) AS k(
      route integer, subject uuid, property text, target text, slot uuid, candidate uuid, more boolean)
    LEFT JOIN LATERAL (${correlateSql(slot, at)}) h ON true
    LEFT JOIN LATERAL (${correlateSql(membership, at)}) m ON h.operation='expand'
    LEFT JOIN LATERAL (${correlateSql(privacy, at)}) p ON true
    LEFT JOIN LATERAL (${correlateSql(candidate, { ...at, max_bytes: '4096' })}) c ON true
    LEFT JOIN LATERAL (${recorded}) r ON true`;
}

async function batch<R extends QueryResultRow>(
  client: PoolClient,
  work: PointWork,
  sql: string,
  rows: readonly object[],
  perKey: Partial<AccessWork>,
  actual: (result: readonly R[]) => Partial<Omit<AccessWork, 'rows' | 'bytes'>>,
) {
  const values = [JSON.stringify(rows)];
  const cost = { ...EMPTY_ACCESS_WORK, ...perKey };
  const n = rows.length;
  const bytes = sourceBytes(values);
  const bound = {
    keys: n * cost.keys,
    witnesses: n * cost.witnesses,
    points: n * cost.points,
    rows: n * cost.rows,
    bytes: bytes + n * cost.bytes,
    emptySeeks: n * cost.emptySeeks,
  };
  return work.accounting.run(
    'Zone catalogue native points',
    bound,
    async () => (await client.query<R>(sql, values)).rows,
    (result) => ({ ...bound, bytes: bytes + sourceBytes(result), ...actual(result) }),
  );
}

/** Read the supplied Subject keys together on the caller's admitted snapshot. */
export function readCatalogueHeaders(
  client: PoolClient,
  work: PointWork,
  keys: readonly { id: string; route: number; home: number }[],
) {
  return batch<Header>(
    client,
    work,
    subjectQuery(),
    keys,
    { keys: 1, points: 4, rows: 9, bytes: 4096, emptySeeks: 1 },
    (rows) => ({ emptySeeks: rows.filter((row) => row.visibility === null).length }),
  );
}

export function readCataloguePairWitnesses(client: PoolClient, work: PointWork, pairs: readonly CataloguePair[]) {
  // Each domain charges its first seek. A lookahead runs for every raw hit, even if rejected.
  return batch<CatalogueHit>(
    client,
    work,
    pairQuery(),
    pairs,
    { keys: 4, witnesses: 4, points: 4, rows: 7, bytes: 1024, emptySeeks: 4 },
    (rows) => {
      const seeks = 2 * pairs.length + rows.length;
      return {
        keys: seeks,
        witnesses: seeks,
        points: seeks,
        emptySeeks: 2 * pairs.length - rows.filter((row) => row.more).length,
      };
    },
  );
}

export function readCatalogueSelections(client: PoolClient, work: PointWork, hits: ReadonlyMap<string, CatalogueHit>) {
  // Native bounds per witness: slot (5), selection (34), privacy (7), candidate (7),
  // recording provenance (12) and the supplied input. Full plans are paid on misses too.
  return batch<Selection>(
    client,
    work,
    selectionQuery(),
    [...hits.values()],
    { keys: 2, witnesses: 1, points: 12, rows: 66, bytes: 8192, emptySeeks: 2 },
    (rows) => ({ emptySeeks: rows.filter((row) => row.head === 'expand' && !row.selected).length }),
  );
}
