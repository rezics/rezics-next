-- Only the current review and the sole appeal mirror decision text. A newer
-- review can share its timestamp with an older delegated decision.
WITH cleared AS (
  UPDATE content.video_decision SET actor_id=nullif(actor_id,:account::uuid),
    principal_id=nullif(principal_id,:account),details='{}'::jsonb
  WHERE package_id=:id::uuid AND revision=ANY(:revisions::integer[])
    AND (actor_id=:account OR principal_id=:account)
  RETURNING operation,revision
), mirrors AS (
  SELECT EXISTS (SELECT 1 FROM cleared WHERE operation='appeal') AS appeal,
    EXISTS (
      SELECT 1 FROM cleared WHERE operation='review' AND revision=(
        SELECT d.revision FROM content.video_decision d
        WHERE d.package_id=:id AND d.operation='review' ORDER BY d.revision DESC LIMIT 1
      )
    ) AS review
), revised AS (
  UPDATE content.video_submission s SET reviewed_by=nullif(s.reviewed_by,:account),
    contributor_principal=nullif(s.contributor_principal,:account),
    draft=CASE WHEN s.gallery_purpose IS NOT NULL AND s.contributor_principal=:account
      THEN jsonb_set(s.draft #- '{rights,credit}','{rights,evidence}','"[removed]"'::jsonb) ELSE s.draft END,
    reason=CASE WHEN s.reviewed_by=:account OR m.review THEN NULL ELSE s.reason END,
    appeal=CASE WHEN m.appeal THEN NULL ELSE s.appeal END
  FROM mirrors m
  WHERE s.route=:route::integer AND s.id=:id AND (s.reviewed_by=:account OR s.contributor_principal=:account OR m.review OR m.appeal)
  RETURNING s.id
)
SELECT EXISTS (SELECT 1 FROM cleared) OR EXISTS (SELECT 1 FROM revised) AS changed;
