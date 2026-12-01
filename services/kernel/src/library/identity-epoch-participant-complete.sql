WITH input AS (
  SELECT $1::integer AS partition_no, $2::uuid AS transaction_id, $3::uuid AS job_id,
         $4::bigint AS job_epoch, $5::text AS scope_digest, $6::jsonb AS frontier, $7::jsonb AS work
),
foreign_originals AS MATERIALIZED (
  -- One exact foreign original is supported here. The next index row detects the held multi-original case.
  SELECT h.*,h.xmin AS terminal_copy_xid
  FROM input i JOIN library.identity_epoch_mapping_follow_original_handoff h
    ON (h.partition_no,h.job_id,h.job_epoch)=(i.partition_no,i.job_id,i.job_epoch)
  ORDER BY h.unit
  LIMIT 2
),
foreign_terminal AS MATERIALIZED (
  SELECT h.unit,h.transaction_id AS enrollment_id,h.owner_follow_transaction_id AS terminal_id,
         h.owner_follow_copy_transaction_id AS copy_id
  FROM input i CROSS JOIN foreign_originals h
  JOIN core.partition own ON own.partition_no=h.partition_no AND own.write_state='active' AND own.moved_to IS NULL
  JOIN semantic.identity_epoch_mapping_head m ON (m.partition_no,m.job_id)=(h.partition_no,h.job_id)
    AND m.follow_enrolled_through=m.unit AND h.unit<=m.unit
  JOIN library.identity_epoch_mapping_follow_cursor f
    ON (f.partition_no,f.job_id,f.job_epoch)=(h.partition_no,h.job_id,h.job_epoch)
    AND f.exhausted AND f.final_unit=m.unit AND f.completion_transaction_id=m.transaction_id
  JOIN semantic.identity_epoch_native_commit cursor_commit
    ON (cursor_commit.partition_no,cursor_commit.transaction_id)=(f.partition_no,f.transaction_id)
    AND cursor_commit.purpose='library-private-follow-counts' AND cursor_commit.xmin=f.xmin
    AND cursor_commit.epoch=own.epoch AND cursor_commit.position<=own.position
    AND cursor_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  JOIN semantic.identity_epoch_step mapping_step
    ON (mapping_step.partition_no,mapping_step.job_id,mapping_step.job_epoch,mapping_step.transaction_id)
      =(m.partition_no,m.job_id,h.job_epoch,m.transaction_id)
    AND mapping_step.scope_digest=i.scope_digest AND mapping_step.frontier=m.frontier
    AND mapping_step.step='mapping' AND mapping_step.version=1 AND mapping_step.state='complete'
  JOIN semantic.identity_epoch_native_commit mapping_finish
    ON (mapping_finish.partition_no,mapping_finish.transaction_id,mapping_finish.epoch,mapping_finish.position)
      =(m.partition_no,m.transaction_id,f.completion_epoch,f.completion_position)
    AND mapping_finish.purpose='mapping' AND mapping_finish.xmin=m.xmin AND mapping_finish.xmin=mapping_step.xmin
    AND (mapping_finish.epoch,mapping_finish.position)=(mapping_step.native_epoch,mapping_step.native_position)
    AND mapping_finish.epoch=own.epoch AND mapping_finish.position<=own.position
    AND mapping_finish.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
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
    AND enrolled.epoch=own.epoch AND enrolled.position<=own.position
    AND enrolled.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  JOIN semantic.identity_epoch_native_commit terminal_copy
    ON (terminal_copy.partition_no,terminal_copy.transaction_id)=(h.partition_no,h.owner_follow_copy_transaction_id)
    AND terminal_copy.purpose='library-private-follow-counts' AND terminal_copy.xmin=h.terminal_copy_xid
    AND terminal_copy.epoch=own.epoch AND terminal_copy.position<=own.position AND terminal_copy.position>enrolled.position
    AND terminal_copy.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  WHERE (SELECT count(*) FROM foreign_originals)=1
    AND h.owner_follow_epoch=h.owner_eof_epoch AND h.owner_follow_position>h.owner_eof_position
)
INSERT INTO semantic.identity_epoch_step
 (partition_no,transaction_id,native_epoch,native_position,job_id,job_epoch,step,version,scope_digest,frontier,state,work)
SELECT c.partition_no,c.transaction_id,c.epoch,c.position,input.job_id,input.job_epoch,
       'library-private-follow-counts',1,input.scope_digest,
       CASE WHEN f.unit IS NULL THEN input.frontier ELSE
         jsonb_set(input.frontier,'{after}',input.frontier->'after' ||
           jsonb_build_array('foreign-follow',f.unit,f.enrollment_id,f.terminal_id,f.copy_id))
       END,
       'complete',input.work
FROM input
JOIN semantic.identity_epoch_native_commit c
  ON (c.partition_no,c.transaction_id)=(input.partition_no,input.transaction_id)
LEFT JOIN foreign_terminal f ON true
WHERE c.partition_no=input.partition_no AND c.transaction_id=input.transaction_id
 AND c.purpose='library-private-follow-counts'
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_scope_plan p
   WHERE p.route BETWEEN input.partition_no * 16 AND input.partition_no * 16 + 15
     AND p.job_id=input.job_id AND p.job_epoch=input.job_epoch AND p.state='building')
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_work w
   WHERE w.partition_no=input.partition_no AND w.job_id=input.job_id AND w.job_epoch=input.job_epoch
     AND NOT w.custodied)
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_work w
   WHERE w.partition_no=input.partition_no AND w.job_id=input.job_id AND w.job_epoch=input.job_epoch
     AND NOT w.follow_complete)
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_scope s
   WHERE s.partition_no=input.partition_no AND s.job_id=input.job_id AND s.job_epoch=input.job_epoch
     AND NOT s.exhausted)
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_scope s
   WHERE s.partition_no=input.partition_no AND s.job_id=input.job_id AND s.job_epoch=input.job_epoch
     AND s.exhausted AND s.owner_readback->>'state' IN ('scanning','folded'))
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_foreign_receiving f
   WHERE f.partition_no=input.partition_no AND f.job_id=input.job_id AND f.job_epoch=input.job_epoch
     AND NOT f.settled)
 AND NOT EXISTS (
   SELECT 1 FROM semantic.identity_epoch_mapping_head m
   WHERE (m.partition_no,m.job_id)=(input.partition_no,input.job_id)
     AND m.follow_enrolled_through IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM library.identity_epoch_mapping_follow_cursor f
       JOIN semantic.identity_epoch_native_commit n
         ON (n.partition_no,n.transaction_id)=(f.partition_no,f.transaction_id)
        AND n.xmin=f.xmin AND n.purpose='library-private-follow-counts'
        AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
       JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
         AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL
       WHERE (f.partition_no,f.job_id,f.job_epoch)=(input.partition_no,input.job_id,input.job_epoch)
         AND f.exhausted AND f.final_unit=m.unit AND m.follow_enrolled_through=m.unit
         AND f.completion_transaction_id=m.transaction_id
     )
 )
 AND (f.unit IS NOT NULL OR NOT EXISTS (SELECT 1 FROM foreign_originals))
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_handoff h
   WHERE h.partition_no=input.partition_no AND h.job_id=input.job_id AND h.job_epoch=input.job_epoch
     AND NOT h.resolved)
RETURNING frontier;
