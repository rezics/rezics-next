-- Mapping owns the immutable ordinal stream. One index seek reads the next original.
-- A missing applied locator for that next original must remain visible and fail closed.
WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job_id,$3::bigint AS job_epoch,$4::integer AS after_unit
), completed AS MATERIALIZED (
  SELECT h.partition_no,h.job_id,h.unit,n.transaction_id,n.epoch,n.position,i.after_unit
  FROM semantic.identity_epoch_mapping_head h
  JOIN semantic.identity_epoch_job j USING(partition_no,job_id)
  JOIN semantic.identity_epoch_control control
    ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  JOIN semantic.identity_epoch_step step
    ON (step.partition_no,step.transaction_id,step.job_id,step.job_epoch,step.scope_digest)
      =(h.partition_no,h.transaction_id,j.job_id,j.epoch,j.scope_digest)
   AND step.step='mapping' AND step.version=1 AND step.state='complete' AND step.frontier=h.frontier
  JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id,n.epoch,n.position)
      =(step.partition_no,step.transaction_id,step.native_epoch,step.native_position)
   AND n.xmin=step.xmin AND n.xmin=h.xmin AND n.purpose='mapping'
  JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
   AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL
  CROSS JOIN input i
  WHERE (j.partition_no,j.job_id,j.epoch)=(i.home,i.job_id,i.job_epoch) AND j.state='pending'
    AND h.follow_enrolled_through=h.unit AND h.frontier->'after'->>1='complete'
    AND i.after_unit BETWEEN 0 AND h.unit
    AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
)
SELECT h.unit AS complete_unit,h.transaction_id::text AS complete_transaction,h.epoch AS complete_epoch,
       h.position::text AS complete_position,p.unit,p.follow_original::text AS original,
       p.follow_previous_terminal::text AS previous_terminal,p.follow_terminal::text AS terminal,
       r.native_partition,r.native_epoch,r.native_position::text,r.native_transaction_id::text
FROM completed h
LEFT JOIN LATERAL (
  SELECT unit,home,follow_original,follow_previous_terminal,follow_terminal
  FROM semantic.identity_epoch_mapping_plan p
  WHERE (p.partition_no,p.job_id)=(h.partition_no,h.job_id)
    AND p.follow_original IS NOT NULL AND p.unit>h.after_unit AND p.unit<=h.unit
  ORDER BY p.unit
  LIMIT 1
) p ON true
LEFT JOIN semantic.identity_epoch_effect_receipt r
  ON (r.partition_no,r.job_id,r.step,r.effect_key,r.native_partition)=(h.partition_no,h.job_id,'mapping',p.unit::text,p.home)
 AND r.kind='add' AND r.native_position>0;
