-- Control custody must already be committed and bind the exact applied component.
-- Settling intentionally writes no identity effect, Source ACK or participant ACK.
WITH admitted AS MATERIALIZED (
  SELECT partition_no,job_id,epoch
  FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3)
    AND state='pending'
  FOR UPDATE
), requested AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.epoch AS job_epoch,$4::text AS effect_key,
         $5::integer AS receiving_partition,$6::integer AS receiving_epoch,
         $7::bigint AS receiving_position,$8::uuid AS receiving_transaction_id,
         $9::integer AS applied_epoch,$10::bigint AS applied_position,
         $11::uuid AS applied_transaction_id
  FROM admitted j
), custodied AS MATERIALIZED (
  SELECT r.*
  FROM requested r
  JOIN semantic.identity_epoch_effect_receipt e
    ON (e.partition_no,e.job_id,e.step,e.effect_key)=(r.partition_no,r.job_id,'library-private-follow-counts',r.effect_key)
  AND (e.native_partition,e.native_epoch,e.native_position,e.native_transaction_id)
     =(r.receiving_partition,r.applied_epoch,r.applied_position,r.applied_transaction_id)
  JOIN semantic.identity_epoch_receiving_custody a
    ON (a.partition_no,a.job_id,a.effect_key)=(e.partition_no,e.job_id,e.effect_key)
  JOIN semantic.identity_epoch_native_commit c
    ON (c.partition_no,c.transaction_id)=(a.partition_no,a.transaction_id)
  JOIN core.partition o ON o.partition_no=c.partition_no AND o.epoch=c.epoch AND o.position>=c.position
  WHERE c.purpose='identity-receiving-custody' AND c.xmin=a.xmin
  AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND o.write_state='active' AND o.moved_to IS NULL
), matched AS MATERIALIZED (
  SELECT q.partition_no,q.job_id,q.job_epoch,q.effect_key,q.settled
  FROM library.identity_epoch_foreign_receiving q
  JOIN custodied r USING(partition_no,job_id,job_epoch,effect_key,receiving_partition,receiving_epoch,
                        receiving_position,receiving_transaction_id)
), settled AS (
  UPDATE library.identity_epoch_foreign_receiving q SET settled=true
  FROM matched m
  WHERE (q.partition_no,q.job_id,q.job_epoch,q.effect_key)=(m.partition_no,m.job_id,m.job_epoch,m.effect_key)
    AND NOT m.settled
  RETURNING q.effect_key
)
SELECT effect_key,true AS advanced FROM settled
UNION ALL SELECT effect_key,false FROM matched WHERE settled;
