-- Bind both forms of reversal to the exact decision on the routed target.
-- Revision holds are independent. A whole-target hold owns one security revision.
WITH input AS NOT MATERIALIZED (
  SELECT :kind::text AS kind, :route::integer AS route, :id::uuid AS id,
         :decision_id::uuid AS decision_id, :revision_id::nullable(uuid) AS revision_id
), decision AS (
  SELECT i.*, d.prior_visibility, d.security_revision
  FROM input i JOIN content.moderation_decision d ON d.route=i.route AND d.decision_id=i.decision_id
  WHERE d.target_kind=i.kind AND d.target_id=i.id AND d.revision_id IS NOT DISTINCT FROM i.revision_id
), exact_restriction AS (
  UPDATE content.post_revision_restriction r SET lifted_at=transaction_timestamp()
  FROM decision d
  WHERE d.kind='post' AND d.revision_id IS NOT NULL AND r.route=d.route
    AND r.decision_id=d.decision_id AND r.post_id=d.id AND r.revision_id=d.revision_id AND r.lifted_at IS NULL
  RETURNING r.route, r.post_id, r.revision_id
), exact_post_change AS (
  UPDATE content.post p SET security_revision=p.security_revision+1
  FROM exact_restriction r
  WHERE p.route=r.route AND p.post_id=r.post_id
  RETURNING p.post_id, p.security_revision::text, r.revision_id
), thread_change AS (
  UPDATE content.thread t SET visibility=d.prior_visibility, security_revision=t.security_revision+1
  FROM decision d
  WHERE d.kind='thread' AND d.revision_id IS NULL AND d.prior_visibility IN ('draft','protected','published')
    AND t.route=d.route AND t.thread_id=d.id AND t.security_revision=d.security_revision
    AND t.visibility='taken_down' AND t.availability='available'
  RETURNING t.thread_id, t.security_revision::text, CASE WHEN t.kind='review' THEN t.first_post_id END AS opening_id
), post_change AS (
  UPDATE content.post p SET visibility=d.prior_visibility, security_revision=p.security_revision+1,
    takedown_revision=NULL
  FROM decision d
  WHERE d.kind='post' AND d.revision_id IS NULL AND d.prior_visibility IN ('draft','protected','published')
    AND p.route=d.route AND p.post_id=d.id AND p.takedown_revision=d.security_revision
    AND p.visibility='taken_down' AND p.availability='available'
  RETURNING p.post_id, p.security_revision::text, p.thread_id,
            CASE WHEN p.reply_to_post_id IS NULL THEN p.post_id END AS opening_id
)
SELECT 'thread'::text AS kind, thread_id AS target_id, security_revision, NULL::uuid AS revision_id,
       thread_id, opening_id
FROM thread_change
UNION ALL
SELECT 'post'::text, post_id, security_revision, NULL::uuid, thread_id, opening_id FROM post_change
UNION ALL
SELECT 'post'::text, post_id, security_revision, revision_id, NULL::uuid, NULL::uuid FROM exact_post_change;
