import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { discardConnection, withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { OpenSearch } from './opensearch.ts';
import { readSearchWriterPhysicalTarget } from './identity-epoch-participant-physical.ts';
import { readSearchRepairWinner } from './writer-guard.ts';

type Withdrawal = {
  job: string;
  bootstrap: string;
  registration: string;
  incarnation: string;
  home: number;
  epoch: number;
  id: string;
  reduction: string;
  after: string;
  through: string;
  generation: string;
  source: string;
  alias: string;
  enrollment: string;
  fence: string;
  token: string;
  completion: string;
  visible: string;
};

// One indexed receiver home and exactly its next unacknowledged log record.
// A fresh observation of the physical winner separates the two database reads.
// Neither an empty reverse relay nor an empty engine response is an ACK.
function candidate(lock: boolean) {
  return `WITH publisher AS MATERIALIZED (
    SELECT j.job,j.native_incarnation,j.observation,j.execution,j.bootstrap AS original,
      p.bootstrap,p.registration,p.definition,p.coverage_keys
    FROM search.generation_publication j
    CROSS JOIN LATERAL semantic.public_filter_published_coverage(
      j.physical_target,j.native_incarnation,(j.binding->>'readDefinition')::uuid,j.job,'{}'::text[]) p
    JOIN semantic.catalogue_origin g ON (g.bootstrap,g.registration,g.definition)=(p.bootstrap,p.registration,p.definition)
    JOIN search.public_filter_coverage_baseline first ON (first.partition_no,first.registration,first.bootstrap,
      first.source_home,first.predecessor)=(0,p.registration,p.bootstrap,0,g.initial_root)
    WHERE j.partition_no=0 AND j.physical_target=$1 AND j.family='subjects' AND j.phase='active'
      AND j.fence IS NULL AND j.subscription_protocol=0 AND j.ack_protocol=0
    LIMIT 2 ${lock ? 'FOR SHARE OF j' : ''}
  ), dirty AS MATERIALIZED (
    SELECT p.*,h.source_home,h.source_epoch,h.acknowledged_position,h.relevant_position,
      h.last_change_generation,h.acknowledged_settlement,h.native_enqueue_revision
    FROM publisher p CROSS JOIN LATERAL (
      SELECT * FROM search.public_filter_coverage_home h
      WHERE (h.partition_no,h.registration)=(0,p.registration) AND h.behind AND h.source_home=$2
      LIMIT 1 ${lock ? 'FOR UPDATE OF h' : ''}
    ) h
    WHERE (SELECT count(*) FROM publisher)=1
      AND (h.baseline_bootstrap,h.acknowledged_baseline,h.acknowledged_observation,h.acknowledged_execution)=
          (p.bootstrap,p.bootstrap,p.observation,p.execution)
      AND h.native_enqueue_revision=h.acknowledged_native_enqueue
      AND h.native_revision IS NULL AND h.native_claim_revision IS NULL
      AND h.acknowledged_native_revision IS NULL AND h.acknowledged_native_claim_revision IS NULL
      AND h.acknowledged_position<h.relevant_position
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(p.coverage_keys))
  ), enrolled AS MATERIALIZED (
    SELECT d.*,b.creation_position,seal.proof->'fence'->>'writeAlias' AS alias,
      seal.proof->'fence'->>'sourceEpoch' AS source_epoch_at_activation FROM dirty d
    JOIN search.public_filter_execution x ON (x.partition_no,x.observation,x.id)=(0,d.observation,d.execution)
    JOIN LATERAL (SELECT semantic.public_filter_native_json(x.repair_settlement::jsonb) AS proof OFFSET 0) seal
      ON seal.proof->>'id'=d.acknowledged_settlement AND seal.proof->>'execution'=d.execution
        AND seal.proof->>'bootstrap'=d.original AND seal.proof->>'closed'='true'
        AND seal.proof->'fence'->>'incarnation'=d.native_incarnation
    JOIN search.public_filter_coverage_baseline b ON (b.partition_no,b.registration,b.bootstrap,b.source_home)=
      (0,d.registration,d.bootstrap,d.source_home) AND b.source_epoch=d.source_epoch
    JOIN semantic.public_filter_home_enrollment e ON (e.partition_no,e.bootstrap)=(d.source_home,d.bootstrap)
      AND (e.registration_partition,e.registration,e.read_definition,e.receipt,e.owner_epoch,e.source_position,
        e.creation_position,e.native_enqueue_revision)=(0,d.registration,d.definition,b.receipt,d.source_epoch,
        b.source_position,b.creation_position,d.native_enqueue_revision)
      AND b.native_enqueue_revision=d.native_enqueue_revision AND e.complete
      AND b.native_revision IS NULL AND b.native_claim_revision IS NULL
      AND e.native_revision IS NULL AND e.native_claim_revision IS NULL
    JOIN core.consumer_checkpoint pin ON (pin.partition_no,pin.consumer)=(d.source_home,e.creation_consumer)
      AND pin.position<=b.creation_position AND (pin.epoch IS NULL OR pin.epoch=d.source_epoch)
    WHERE d.acknowledged_position=b.source_position OR (d.acknowledged_position>b.source_position AND EXISTS (
      SELECT FROM semantic.catalogue_withdrawal w
        JOIN semantic.catalogue_target t ON t.fingerprint=w.target_hash AND t.claimed_by=w.bootstrap AND NOT t.referenced
        WHERE (w.bootstrap,w.home,w.through_position,w.epoch)=
        (d.bootstrap,d.source_home,d.acknowledged_position,d.source_epoch)))
    ${lock ? 'FOR SHARE OF e,b,pin,x' : ''}
  )
  SELECT d.job,d.bootstrap,d.registration,d.native_incarnation AS incarnation,
    d.alias,g.enrollment_generation::text AS enrollment,g.fence_generation::text AS fence,
    d.source_home AS home,d.source_epoch AS epoch,s.subject_id AS id,l.transaction_id AS reduction,
    d.acknowledged_position::text AS after,l.position::text AS through,d.last_change_generation::text AS generation,
    w.source_position::text AS source,w.catalogue_delete_token AS token,w.visible_transaction_id AS completion,w.visible_position::text AS visible
  FROM enrolled d
  JOIN core.partition owner ON owner.partition_no=d.source_home AND owner.write_state='active' AND owner.epoch=d.source_epoch
  JOIN semantic.public_filter_privacy_head n ON n.partition_no=d.source_home AND n.owner_epoch=d.source_epoch
    AND NOT n.population_fenced AND n.position=d.relevant_position
  JOIN semantic.public_filter_privacy_log l ON (l.partition_no,l.owner_epoch,l.position)=
    (d.source_home,d.source_epoch,d.acknowledged_position+1)
  JOIN editorial.write_basis basis ON (basis.partition_no,basis.epoch,basis.transaction_id)=
    (d.source_home,d.source_epoch,l.transaction_id)
  JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)=(d.source_home,d.source_epoch,basis.position,0)
    AND e.type='com.rezics.subject.visibility_changed.v1' AND e.data->>'id'=e.subject
  JOIN semantic.subject s ON (s.route,s.subject_id)=((l.affected->0->>'route')::integer,(l.affected->0->>'subject')::uuid)
    AND s.route/16=d.source_home AND s.subject_id::text=e.subject AND s.visibility IN ('hidden','taken_down')
    AND s.visibility=e.data->>'visibility' AND s.security_revision::text=e.data->>'security_revision'
  JOIN core.partition root ON root.partition_no=0 AND root.write_state='active' AND root.epoch::text=d.source_epoch_at_activation
  JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target,g.incarnation,g.owner_epoch)=
    (d.source_home,$1,d.native_incarnation,d.source_epoch) AND g.write_alias=d.alias AND g.closed_token IS NULL
    AND g.publication_fence IS NULL
  JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(d.source_home,$1,s.subject_id)
    AND w.incarnation=d.native_incarnation AND w.owner_epoch=d.source_epoch AND w.writer_token IS NULL
    AND w.closed_job IS NULL AND w.dispatch_state='settled' AND w.source_position>=basis.position
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
    AND w.visible_position>w.source_position AND w.catalogue_delete_token IS NOT NULL
    AND basis.position>d.creation_position
  WHERE l.cause='subject' AND l.impacts=l.affected AND l.affected=jsonb_build_array(jsonb_build_object(
    'kind','subject','route',s.route,'subject',s.subject_id))
    AND NOT EXISTS (SELECT FROM semantic.catalogue_target t WHERE t.fingerprint=sha256(uuid_send(s.subject_id)))
    AND NOT EXISTS (SELECT FROM semantic.redirect r WHERE (r.route,r.subject_id)=(s.route,s.subject_id))
  ${lock ? 'FOR SHARE OF root,owner,n,l,basis,e,s,g,w' : ''}`;
}
const openCandidate = candidate(false);
const closeCandidate = candidate(true);

// The scheduling cursor conveys no authority. On restart, seek the durable
// behind index from zero. A blocked home cannot monopolize every turn.
export async function nextCatalogueHome(pool: Pool, index: string, after: number, deadline: number) {
  const result = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<{ source_home: number }>(
      `SELECT h.source_home FROM search.generation_publication j
      JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,j.observation)
      JOIN semantic.catalogue_origin c ON c.registration=o.registration AND c.bootstrap=substring(j.bootstrap from 3)::uuid
      CROSS JOIN LATERAL (
        SELECT h.source_home FROM search.public_filter_coverage_home h
        WHERE (h.partition_no,h.registration)=(0,o.registration) AND h.behind AND h.source_home>$2
        ORDER BY h.source_home LIMIT 1
      ) h
      WHERE j.partition_no=0 AND j.physical_target=$1 AND j.family='subjects' AND j.phase='active'
        AND j.fence IS NULL AND j.subscription_protocol=0 AND j.ack_protocol=0 LIMIT 1`,
      [index, after],
    ),
  );
  return result.rows[0]?.source_home;
}

export async function settleCatalogueWithdrawal(
  pool: Pool,
  search: OpenSearch,
  index: string,
  home: number,
  deadline: number,
) {
  const opened = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<Withdrawal>(openCandidate, [index, home]),
  );
  const cut = opened.rows[0];
  if (!cut || opened.rowCount !== 1) return false;
  const current = async () => {
    const physical = await readSearchWriterPhysicalTarget(search, index);
    return physical.incarnation === cut.incarnation && physical.writeAlias === cut.alias;
  };
  if (!(await current())) return false;
  await readSearchRepairWinner(search, index, { id: cut.id, op: 'delete', version: BigInt(cut.source) });
  if (!(await current())) return false;
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN');
    try {
      const receiver = await client.query(
        `SELECT r.id FROM core.partition p
          JOIN search.public_filter_target t ON t.partition_no=p.partition_no AND t.physical_target=$1 AND t.incarnation=$2
          JOIN search.public_filter_registration r ON (r.partition_no,r.physical_target,r.id)=(p.partition_no,$1,$3)
          JOIN semantic.catalogue_origin c ON c.bootstrap=$4 AND c.registration=r.id
          JOIN core.partition_coverage cover ON cover.singleton AND cover.ready AND cover.generation=c.placement
          JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=c.authority
          JOIN dbos.workflow_writer_fence_domain f ON f.singleton AND f.restore_generation=c.restore
          JOIN search.generation_publication j ON (j.partition_no,j.job,j.physical_target,j.native_incarnation)=(0,$5,$1,$2)
          JOIN search.public_filter_observation o ON (o.partition_no,o.observation,o.registration)=(0,j.observation,r.id)
          WHERE p.partition_no=0 AND p.write_state='active' AND r.state='active'
            AND o.state='open' AND o.expires_at>extract(epoch FROM clock_timestamp())*1000
          FOR SHARE OF p,t,cover,a,f,j,o FOR UPDATE OF r`,
        [index, cut.incarnation, cut.registration, cut.bootstrap, cut.job],
      );
      const closed = receiver.rowCount === 1 && (await client.query<Withdrawal>(closeCandidate, [index, home]));
      if (!closed || closed.rowCount !== 1 || !isDeepStrictEqual(closed.rows[0], cut)) {
        await client.query('ROLLBACK');
        return false;
      }
      // Unique target custody serializes even an uncommitted first reference.
      // A later registration marks the claimed key and fences this publication.
      const result = await client.query(
        `WITH claimed AS (
          INSERT INTO semantic.catalogue_target(fingerprint,referenced,claimed_by)
          VALUES (sha256(uuid_send($1::uuid)),false,$2)
          ON CONFLICT DO NOTHING RETURNING fingerprint
        ), recorded AS (
          INSERT INTO semantic.catalogue_withdrawal(bootstrap,home,epoch,through_position,change_generation,
            target_hash,reduction,source_position,visible_transaction,visible_position,delete_token)
          SELECT $2,$3,$4,$5,$6,fingerprint,$7,$8,$9,$10,$12 FROM claimed
          RETURNING bootstrap,home,epoch,through_position,change_generation
        )
        UPDATE search.public_filter_coverage_home h
        SET acknowledged_position=a.through_position,behind=h.relevant_position>a.through_position
        FROM recorded a
        WHERE (h.partition_no,h.registration,h.source_home,h.baseline_bootstrap,h.acknowledged_baseline)=
          (0,$11,a.home,a.bootstrap,a.bootstrap) AND h.source_epoch=a.epoch AND h.behind
          AND h.acknowledged_position=a.through_position-1 AND h.last_change_generation=a.change_generation
          AND h.relevant_position>=a.through_position AND semantic.catalogue_origin_current(a.bootstrap)
          AND EXISTS (SELECT FROM search.public_filter_observation o
            WHERE (o.partition_no,o.observation,o.registration)=(0,h.acknowledged_observation,h.registration)
              AND o.state='open' AND o.expires_at>extract(epoch FROM clock_timestamp())*1000)`,
        [
          cut.id,
          cut.bootstrap,
          cut.home,
          cut.epoch,
          cut.through,
          cut.generation,
          cut.reduction,
          cut.source,
          cut.completion,
          cut.visible,
          cut.registration,
          cut.token,
        ],
      );
      if (result.rowCount !== 1 || Date.now() >= deadline) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query('COMMIT');
      return true;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollback) {
        discardConnection(client, rollback as Error);
      }
      throw error;
    }
  });
}
