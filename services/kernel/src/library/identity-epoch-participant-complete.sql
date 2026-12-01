WITH input AS (
  SELECT $1::integer AS partition_no, $2::uuid AS transaction_id, $3::uuid AS job_id,
         $4::bigint AS job_epoch, $5::text AS scope_digest, $6::jsonb AS frontier, $7::jsonb AS work
)
INSERT INTO semantic.identity_epoch_step
 (partition_no,transaction_id,native_epoch,native_position,job_id,job_epoch,step,version,scope_digest,frontier,state,work)
SELECT c.partition_no,c.transaction_id,c.epoch,c.position,input.job_id,input.job_epoch,
       'library-private-follow-counts',1,input.scope_digest,input.frontier,'complete',input.work
FROM semantic.identity_epoch_native_commit c, input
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
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_mapping_follow_original_handoff f
   WHERE (f.partition_no,f.job_id,f.job_epoch)=(input.partition_no,input.job_id,input.job_epoch)
 )
 AND NOT EXISTS (
   SELECT 1 FROM library.identity_epoch_participant_handoff h
   WHERE h.partition_no=input.partition_no AND h.job_id=input.job_id AND h.job_epoch=input.job_epoch
     AND NOT h.resolved)
RETURNING transaction_id;
