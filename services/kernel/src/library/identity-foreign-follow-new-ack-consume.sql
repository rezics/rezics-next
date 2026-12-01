-- The caller holds the all-writer account lock and has rechecked raw allowance and the native account preparation.
WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::text binding,
         $6::integer account_route,$7::uuid account_id,$8::uuid original,$9::bigint revision,$10::boolean eligible,
         $11::integer target_route,$12::uuid target_id,$13::uuid receipt_tx
), recorded AS (
  INSERT INTO library.identity_epoch_foreign_follow_new_ack
    (partition_no,job_id,job_epoch,unit,binding_digest,account_id,transaction_id)
  SELECT i.home,i.job,i.epoch,i.unit,i.binding,i.account_id,i.receipt_tx
  FROM input i
  JOIN library.follow_count_source s
    ON (s.route,s.account_id,s.target_type,s.target_id,s.revision,s.desired_eligible)
      =(i.account_route,i.account_id,'subject',i.original,i.revision,i.eligible)
  JOIN library.follow_count_destination d
    ON (d.route,d.account_id,d.target_type,d.original_id,d.destination_route,d.destination_id)
      =(s.route,s.account_id,s.target_type,s.target_id,i.target_route,i.target_id)
  ON CONFLICT DO NOTHING
  RETURNING unit
), consumed AS (
  UPDATE library.follow_count_source s SET pending_since=NULL
  FROM input i,recorded
  WHERE (s.route,s.account_id,s.target_type,s.target_id,s.revision)
    =(i.account_route,i.account_id,'subject',i.original,i.revision)
    AND s.pending_since IS NOT NULL
)
SELECT unit FROM recorded;
