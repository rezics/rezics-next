-- unbound: one input route scopes the target and related review thread updates; the checker does not trace route columns through data-modifying CTEs
-- The partition executor serializes this point decision with other writes.
-- Native bigint arithmetic cannot reuse or round a previous revision.
WITH input AS NOT MATERIALIZED (
  SELECT :kind::text AS kind, :route::integer AS route, :id::uuid AS id
), board_change AS (
  UPDATE content.publication_policy SET visibility = 'taken_down', security_revision = security_revision + 1
  FROM input i
  WHERE i.kind = 'board' AND content.publication_policy.route = i.route AND board_id = i.id
  RETURNING security_revision::text
), thread_change AS (
  UPDATE content.thread SET visibility = 'taken_down', security_revision = security_revision + 1,
    review_live = CASE WHEN content.thread.kind = 'review' THEN false ELSE content.thread.review_live END
  FROM input i
  WHERE i.kind = 'thread' AND content.thread.route = i.route AND thread_id = i.id
  RETURNING WITH (OLD AS previous)
    security_revision, previous.visibility, previous.security_revision AS previous_revision
), post_change AS (
  UPDATE content.post SET visibility = 'taken_down', security_revision = security_revision + 1,
    takedown_revision = security_revision + 1
  FROM input i
  WHERE i.kind = 'post' AND content.post.route = i.route AND post_id = i.id
  RETURNING WITH (OLD AS previous)
    content.post.route, content.post.thread_id, content.post.post_id,
    security_revision, previous.visibility, previous.takedown_revision AS previous_revision
), review_post_change AS (
  UPDATE content.thread t SET review_live = false
  FROM post_change p CROSS JOIN input i
  WHERE t.route = i.route AND t.route = p.route AND t.thread_id = p.thread_id
    AND t.kind = 'review' AND t.first_post_id = p.post_id AND t.review_live
  RETURNING t.thread_id
), changed AS (
  SELECT security_revision, visibility, previous_revision FROM thread_change
  UNION ALL
  SELECT security_revision, visibility, previous_revision FROM post_change
)
SELECT security_revision, NULL::text AS prior_visibility FROM board_change
UNION ALL
-- A subsequent decision may supersede a takedown. Carry the original visibility
-- only through an exact match on the decision that still holds the target.
SELECT c.security_revision::text,
       CASE WHEN c.visibility = 'taken_down' THEN (
         SELECT d.prior_visibility FROM content.moderation_decision d
         WHERE d.route = i.route AND d.target_kind = i.kind AND d.target_id = i.id
           AND d.security_revision = c.previous_revision AND d.revision_id IS NULL
       ) ELSE c.visibility END AS prior_visibility
FROM changed c CROSS JOIN input i;
