WITH input AS MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job,$3::bigint AS epoch,$4::uuid AS transaction_id
), basis AS MATERIALIZED (
  SELECT f.partition_no,f.job_id,f.job_epoch,f.final_unit,f.foreign_verified_after,
         f.foreign_verified_digest,own.epoch AS owner_epoch,own.position AS owner_position
  FROM input i
  JOIN semantic.identity_epoch_job j
    ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch) AND j.state='pending'
  JOIN semantic.identity_epoch_control c
    ON (c.partition_no,c.pending_job,c.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  JOIN library.identity_epoch_mapping_follow_cursor f
    ON (f.partition_no,f.job_id,f.job_epoch)=(j.partition_no,j.job_id,j.epoch)
    AND f.exhausted AND NOT f.foreign_verified_eof
  JOIN core.partition own
    ON own.partition_no=f.partition_no AND own.write_state='active' AND own.moved_to IS NULL
  JOIN semantic.identity_epoch_native_commit cursor_commit
    ON (cursor_commit.partition_no,cursor_commit.transaction_id)=(f.partition_no,f.transaction_id)
    AND cursor_commit.purpose='library-private-follow-counts' AND cursor_commit.xmin=f.xmin
    AND cursor_commit.epoch=own.epoch AND cursor_commit.position<=own.position
    AND cursor_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  JOIN semantic.identity_epoch_mapping_head m
    ON (m.partition_no,m.job_id)=(f.partition_no,f.job_id)
    AND (m.unit,m.follow_enrolled_through,m.transaction_id)=(f.final_unit,f.final_unit,f.completion_transaction_id)
  JOIN semantic.identity_epoch_step mapping_step
    ON (mapping_step.partition_no,mapping_step.job_id,mapping_step.job_epoch,mapping_step.transaction_id)
      =(m.partition_no,m.job_id,f.job_epoch,m.transaction_id)
    AND mapping_step.scope_digest=j.scope_digest AND mapping_step.frontier=m.frontier
    AND mapping_step.step='mapping' AND mapping_step.version=1 AND mapping_step.state='complete'
  JOIN semantic.identity_epoch_native_commit mapping_finish
    ON (mapping_finish.partition_no,mapping_finish.transaction_id,mapping_finish.epoch,mapping_finish.position)
      =(m.partition_no,m.transaction_id,f.completion_epoch,f.completion_position)
    AND mapping_finish.purpose='mapping' AND mapping_finish.xmin=m.xmin AND mapping_finish.xmin=mapping_step.xmin
    AND (mapping_finish.epoch,mapping_finish.position)=(mapping_step.native_epoch,mapping_step.native_position)
    AND mapping_finish.epoch=own.epoch AND mapping_finish.position<=own.position
    AND mapping_finish.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  FOR UPDATE OF j,f
), next AS MATERIALIZED (
  SELECT h.*
  FROM basis b CROSS JOIN LATERAL (
    SELECT h.*,h.xmin AS terminal_copy_xid
    FROM library.identity_epoch_mapping_follow_original_handoff h
    WHERE (h.partition_no,h.job_id,h.job_epoch)=(b.partition_no,b.job_id,b.job_epoch)
      AND h.unit>b.foreign_verified_after
    ORDER BY h.unit LIMIT 1
  ) h
), verified AS MATERIALIZED (
  SELECT h.unit,encode(sha256(convert_to(jsonb_build_array(
    b.foreign_verified_digest,h.unit,h.original,h.previous_terminal,h.terminal,h.mapping_partition,
    h.mapping_epoch,h.mapping_position::text,h.mapping_transaction_id,h.transaction_id,
    h.owner_eof_epoch,h.owner_eof_position::text,h.owner_eof_transaction_id,
    h.owner_follow_epoch,h.owner_follow_position::text,h.owner_follow_transaction_id,h.owner_follow_copy_transaction_id
  )::text,'UTF8')),'hex') AS digest
  FROM basis b CROSS JOIN next h
  JOIN semantic.identity_epoch_mapping_plan p ON (p.partition_no,p.job_id,p.unit)=(h.partition_no,h.job_id,h.unit)
    AND (p.home,p.follow_original,p.follow_previous_terminal,p.follow_terminal)
      =(h.mapping_partition,h.original,h.previous_terminal,h.terminal)
  JOIN semantic.identity_epoch_effect_receipt r
    ON (r.partition_no,r.job_id,r.step,r.effect_key,r.native_partition,r.native_epoch,r.native_position,r.native_transaction_id)
      =(h.partition_no,h.job_id,'mapping',h.unit::text,h.mapping_partition,h.mapping_epoch,h.mapping_position,h.mapping_transaction_id)
    AND r.kind='add'
  JOIN semantic.identity_epoch_native_commit enrolled
    ON (enrolled.partition_no,enrolled.transaction_id)=(h.partition_no,h.transaction_id)
    AND enrolled.purpose='library-private-follow-counts' AND enrolled.xmin=h.enrollment_xid
    AND enrolled.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  JOIN semantic.identity_epoch_native_commit terminal_copy
    ON (terminal_copy.partition_no,terminal_copy.transaction_id)=(h.partition_no,h.owner_follow_copy_transaction_id)
    AND terminal_copy.purpose='library-private-follow-counts' AND terminal_copy.xmin=h.terminal_copy_xid
    AND terminal_copy.position>enrolled.position
    AND terminal_copy.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  WHERE h.unit<=b.final_unit
    AND enrolled.epoch=b.owner_epoch AND terminal_copy.epoch=b.owner_epoch
    AND terminal_copy.position<=b.owner_position
    AND h.owner_follow_epoch=h.owner_eof_epoch AND h.owner_follow_position>h.owner_eof_position
)
UPDATE library.identity_epoch_mapping_follow_cursor f
SET foreign_verified_after=COALESCE(v.unit,f.foreign_verified_after),
    foreign_verified_count=f.foreign_verified_count + CASE WHEN v.unit IS NULL THEN 0 ELSE 1 END,
    foreign_verified_digest=COALESCE(v.digest,f.foreign_verified_digest),
    foreign_verified_eof=v.unit IS NULL,
    transaction_id=i.transaction_id
FROM input i CROSS JOIN basis b LEFT JOIN verified v ON true
WHERE (f.partition_no,f.job_id,f.job_epoch)=(b.partition_no,b.job_id,b.job_epoch)
  AND (v.unit IS NOT NULL OR (f.foreign_verified_count>0 AND NOT EXISTS (SELECT 1 FROM next)))
RETURNING f.foreign_verified_eof;
