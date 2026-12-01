-- migrate:up
CREATE INDEX identity_epoch_participant_scope_owner_verification
 ON library.identity_epoch_participant_scope
 (partition_no,job_id,job_epoch,(owner_readback->>'state') DESC,source_route,source_id,plan_key)
 WHERE exhausted AND owner_readback->>'state' IN ('scanning','folded')
   AND owner_readback->'verification'->>'state' IS DISTINCT FROM 'matched';

-- migrate:down
DROP INDEX library.identity_epoch_participant_scope_owner_verification;
