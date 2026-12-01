-- migrate:up
CREATE INDEX identity_epoch_participant_scope_owner_publication
 ON library.identity_epoch_participant_scope
 (source_route,source_id,owner_id,job_id,job_epoch,plan_key)
 WHERE exhausted AND owner_readback->>'state'='folded'
   AND owner_readback->'verification'->>'state'='matched'
   AND owner_readback->'publication'->>'state' IS DISTINCT FROM 'readback';

-- migrate:down
DROP INDEX library.identity_epoch_participant_scope_owner_publication;
