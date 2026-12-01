import type { Pool } from 'pg';
import { requireAccessDeadline } from '../../../src/access/unavailable.ts';
import { readPartitions } from '../../../src/partition/partition.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../../src/semantic/contract/subject-values.ts';
import { currentReadSnapshot, withReadTransaction } from '../../../src/semantic/read.ts';
import { slotId } from '../../../src/semantic/slots.ts';


const maxKeys = 100;
type CoverRow = {
  id: string;
  type: string;
  visibility: string;
  security_revision: string;
  transaction_id: string;
  redirect: string | null;
  image_history: boolean;
  representative_link: boolean;
};

const readCoverDependencies = `SELECT wanted.id::text AS id, subject.type, subject.visibility,
       subject.security_revision::text AS security_revision,
       subject.recorded_transaction_id::text AS transaction_id,
       redirect.target::text AS redirect,
       EXISTS (
         SELECT 1 FROM semantic.fact
         WHERE route = wanted.route AND subject_id = wanted.id AND slot_id = wanted.image_slot
       ) AS image_history,
       EXISTS (
         SELECT 1 FROM semantic.outbound_link
         WHERE route = wanted.route AND subject_id = wanted.id
           AND context_id = $1::uuid AND property = 'rezics:representativeEdition'
           AND filter_value = '00000000-0000-0000-0000-000000000000'::uuid AND present
       ) AS representative_link
FROM unnest($2::integer[], $3::uuid[], $4::uuid[]) AS wanted(route, id, image_slot)
JOIN LATERAL (
  SELECT type, visibility, security_revision, recorded_transaction_id
  FROM semantic.subject
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) subject ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true`;

type Proof =
  | { state: 'unsupported'; reason: 'subject-shape' | 'dependent-projection' | 'bounded-input' }
  | { state: 'unavailable' }
  | { state: 'observed'; verify(): Promise<'current' | 'changed' | 'unavailable'> };

/**
 * Observes image-slot history and the Global representative Edition inside the display snapshot.
 * The fixture compares this evidence with a fresh snapshot. It never serves a summary.
 */
export async function observeSummaryEnvelopeCoverAbsence(
  pool: Pool,
  requested: readonly string[],
  deadline: number,
): Promise<Proof> {
  requireAccessDeadline(deadline);
  if (!requested.length || requested.length > maxKeys) return { state: 'unsupported', reason: 'bounded-input' };
  // A separately acquired snapshot cannot certify an already materialized display.
  if (!currentReadSnapshot(pool)) return { state: 'unavailable' };
  const ids = [...new Set(requested)].sort();
  const routes = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Expected native routed Subject id');
    return route;
  });
  const homes = [...new Set(routes.map(partitionOf))].sort((a, b) => a - b);
  const imageSlots = ids.map((id) => slotId(id, 'schema:image'));

  async function read() {
    return withReadTransaction(
      pool,
      async (client) => {
        const placement = [...(await readPartitions(client, homes))].sort((a, b) => a.partitionNo - b.partitionNo);
        if (
          placement.length !== homes.length ||
          placement.some(({ partitionNo }, index) => partitionNo !== homes[index]) ||
          placement.some((home) => home.writeState !== 'active' || home.movedTo !== null) ||
          new Set(placement.map((home) => home.node)).size !== 1
        )
          return { state: 'unavailable' } as const;
        const { rows } = await client.query<CoverRow>(readCoverDependencies, [GLOBAL_SUBJECT_CONTEXT, routes, ids, imageSlots]);
        const byId = new Map(rows.map((row) => [row.id, row]));
        if (rows.length !== ids.length || byId.size !== ids.length)
          return { state: 'unsupported', reason: 'subject-shape' } as const;
        const exact = [];
        for (const id of ids) {
          const row = byId.get(id);
          if (!row || row.visibility !== 'visible' || row.redirect !== null)
            return { state: 'unsupported', reason: 'subject-shape' } as const;
          if (row.image_history || row.representative_link)
            return { state: 'unsupported', reason: 'dependent-projection' } as const;
          exact.push([id, row.type, row.security_revision, row.transaction_id]);
        }
        // Keep placement epochs in the same observation as the Subject dependencies.
        const witness = JSON.stringify([
          placement.map(({ partitionNo, node, epoch }) => [partitionNo, node, epoch]),
          exact,
        ]);
        requireAccessDeadline(deadline);
        return { state: 'observed', witness } as const;
      },
      deadline,
    );
  }

  const before = await read();
  if (before.state !== 'observed') return before;
  return {
    state: 'observed',
    async verify() {
      requireAccessDeadline(deadline);
      if (currentReadSnapshot(pool)) return 'unavailable';
      const after = await read();
      if (after.state === 'unavailable') return 'unavailable';
      return after.state === 'observed' && after.witness === before.witness ? 'current' : 'changed';
    },
  };
}
