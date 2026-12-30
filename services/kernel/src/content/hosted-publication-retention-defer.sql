-- A revision can settle this key between discovery and a failed cleanup attempt.
-- Only the still-pending obligation may carry an issue.
WITH deferred AS (
  UPDATE content.hosted_publication_retention_pending
  SET available_at=:available_at::timestamptz
  WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND stage_id=:stage_id::uuid
  RETURNING route,catalogue_id,stage_id
)
INSERT INTO content.hosted_publication_retention_issue
  (route,catalogue_id,stage_id,owner_epoch,source_revision_id,candidate_generation_id,state)
SELECT route,catalogue_id,stage_id,:owner_epoch::bigint,:source_revision_id::uuid,
       :candidate_generation_id::nullable(uuid),:state::text
FROM deferred
ON CONFLICT (route,catalogue_id,stage_id) DO UPDATE
SET owner_epoch=EXCLUDED.owner_epoch,source_revision_id=EXCLUDED.source_revision_id,
    candidate_generation_id=EXCLUDED.candidate_generation_id,state=EXCLUDED.state,
    observed_at=clock_timestamp();
