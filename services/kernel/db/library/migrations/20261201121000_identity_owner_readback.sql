-- migrate:up
ALTER TABLE library.identity_epoch_participant_scope
 ADD COLUMN owner_readback jsonb,
 ADD CONSTRAINT identity_epoch_participant_scope_owner_readback_check
 CHECK (owner_readback IS NULL OR
  (octet_length(owner_readback::text) <= 1024
   AND COALESCE(owner_readback->>'state' IN ('scanning','folded','empty'),false)));

UPDATE library.identity_epoch_participant_scope s
 SET owner_readback='{"state":"scanning"}'::jsonb
 FROM library.identity_scope_plan p
 WHERE (p.route,p.collection_id,p.plan_key)=(s.source_route,s.source_id,s.plan_key)
   AND p.job_id=s.job_id AND p.job_epoch=s.job_epoch AND p.account_id=s.owner_id
   AND p.state='sealed' AND p.scope='collection-source'
   AND p.source_identity->>'scope'='private_builtin'
   AND p.source_identity->>'incarnation'=p.collection_id::text || ':everything';

CREATE INDEX identity_epoch_participant_scope_owner_readback
 ON library.identity_epoch_participant_scope
 (partition_no,job_id,job_epoch,(owner_readback->>'state') DESC,source_route,source_id,plan_key)
 WHERE exhausted AND owner_readback->>'state' IN ('scanning','folded');

-- migrate:down
DROP INDEX library.identity_epoch_participant_scope_owner_readback;
ALTER TABLE library.identity_epoch_participant_scope DROP COLUMN owner_readback;
