-- Serialize with completion under the admitted job. Only an exact expected effect
-- with a committed job-home plan can enter the queue.
WITH admitted AS MATERIALIZED (
  SELECT partition_no,job_id,epoch,scope_digest
  FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3)
    AND state='pending'
  FOR UPDATE
), requested AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.epoch AS job_epoch,j.scope_digest,$4::text AS effect_key,
         $5::integer AS receiving_partition,$6::integer AS receiving_epoch,
         $7::bigint AS receiving_position,$8::uuid AS receiving_transaction_id,
         $9::uuid AS plan_transaction_id,$10::integer AS plan_epoch,
         $11::bigint AS plan_position,$12::jsonb AS binding,$13::text AS seal_digest
  FROM admitted j
), expected AS MATERIALIZED (
  SELECT r.*,e.native_transaction_id AS applied_transaction_id
  FROM requested r
  JOIN semantic.identity_epoch_receiving_plan p USING(partition_no,job_id,job_epoch,effect_key)
  JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(p.partition_no,p.transaction_id)
    AND c.purpose='identity-receiving-plan' AND c.xmin=p.xmin
    AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  JOIN core.partition o ON o.partition_no=c.partition_no AND o.epoch=c.epoch
    AND o.position>=c.position AND o.write_state='active' AND o.moved_to IS NULL
  JOIN semantic.identity_epoch_effect_receipt e
    ON (e.partition_no,e.job_id,e.effect_key)=(r.partition_no,r.job_id,r.effect_key)
  WHERE p.binding=r.binding AND r.scope_digest=r.binding->>'scopeDigest' AND e.step='library-private-follow-counts'
    AND (c.transaction_id,c.epoch,c.position)=(r.plan_transaction_id,r.plan_epoch,r.plan_position)
), added AS (
  INSERT INTO library.identity_epoch_foreign_receiving
    (partition_no,job_id,job_epoch,effect_key,receiving_partition,receiving_epoch,receiving_position,
     receiving_transaction_id,plan_transaction_id,seal_digest)
  SELECT partition_no,job_id,job_epoch,effect_key,receiving_partition,receiving_epoch,receiving_position,
         receiving_transaction_id,plan_transaction_id,seal_digest
  FROM expected r
  WHERE applied_transaction_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM semantic.identity_epoch_step s
    WHERE (s.partition_no,s.job_id,s.job_epoch)=(r.partition_no,r.job_id,r.job_epoch)
      AND s.step='library-private-follow-counts' AND s.version=1 AND s.state='complete'
  )
  ON CONFLICT DO NOTHING
  RETURNING effect_key
)
SELECT effect_key,true AS inserted,false AS settled FROM added
UNION ALL
SELECT q.effect_key,false,q.settled
FROM library.identity_epoch_foreign_receiving q
JOIN expected r USING(partition_no,job_id,job_epoch,effect_key,receiving_partition,receiving_epoch,
                      receiving_position,receiving_transaction_id,plan_transaction_id,seal_digest);
