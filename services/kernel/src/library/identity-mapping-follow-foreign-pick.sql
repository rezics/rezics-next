WITH pending AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.epoch,j.scope_digest,f.dispatch_after_unit
  FROM semantic.identity_epoch_job j
  JOIN semantic.identity_epoch_control control
    ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  JOIN library.identity_epoch_mapping_follow_cursor f
    ON (f.partition_no,f.job_id,f.job_epoch)=(j.partition_no,j.job_id,j.epoch) AND f.exhausted
  JOIN semantic.identity_epoch_native_commit cursor_commit
    ON (cursor_commit.partition_no,cursor_commit.transaction_id)=(f.partition_no,f.transaction_id)
    AND cursor_commit.xmin=f.xmin AND cursor_commit.purpose='library-private-follow-counts'
  JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active' AND p.moved_to IS NULL
    AND p.epoch=cursor_commit.epoch AND p.position>=cursor_commit.position
  WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='pending'
  FOR UPDATE OF j
), next AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.dispatch_after_unit,j.scope_digest,q.*
  FROM pending j
  CROSS JOIN LATERAL (
    (SELECT h.unit,h.original,h.previous_terminal,h.terminal,h.mapping_partition,h.mapping_epoch,h.mapping_position,
            h.mapping_transaction_id,h.transaction_id,COALESCE(h.enrollment_xid,h.xmin) AS enrollment_xid,0 AS priority
     FROM library.identity_epoch_mapping_follow_original_handoff h
     WHERE (h.partition_no,h.job_id,h.job_epoch)=(j.partition_no,j.job_id,j.epoch) AND h.owner_follow_transaction_id IS NULL
       AND h.unit>j.dispatch_after_unit ORDER BY h.unit LIMIT 1)
    UNION ALL
    (SELECT h.unit,h.original,h.previous_terminal,h.terminal,h.mapping_partition,h.mapping_epoch,h.mapping_position,
            h.mapping_transaction_id,h.transaction_id,COALESCE(h.enrollment_xid,h.xmin) AS enrollment_xid,1 AS priority
     FROM library.identity_epoch_mapping_follow_original_handoff h
     WHERE (h.partition_no,h.job_id,h.job_epoch)=(j.partition_no,j.job_id,j.epoch) AND h.owner_follow_transaction_id IS NULL
       AND h.unit<=j.dispatch_after_unit ORDER BY h.unit LIMIT 1)
    ORDER BY priority,unit LIMIT 1
  ) q
)
SELECT x.dispatch_after_unit,x.scope_digest,x.unit,x.original::text,x.previous_terminal::text,x.terminal::text,
       x.mapping_partition,x.mapping_epoch,x.mapping_position::text,x.mapping_transaction_id::text,x.transaction_id::text,
       n.transaction_id IS NOT NULL AND r.native_transaction_id IS NOT NULL AS verified
FROM next x
LEFT JOIN core.partition own ON own.partition_no=x.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(own.partition_no,x.transaction_id)
  AND n.xmin=x.enrollment_xid AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN semantic.identity_epoch_effect_receipt r
 ON (r.partition_no,r.job_id,r.step,r.effect_key,r.native_partition,r.native_epoch,r.native_position,r.native_transaction_id)
   =(x.partition_no,x.job_id,'mapping',x.unit::text,x.mapping_partition,x.mapping_epoch,x.mapping_position,x.mapping_transaction_id)
 AND r.kind='add';
