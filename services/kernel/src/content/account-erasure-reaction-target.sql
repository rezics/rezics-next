-- A target has at most one vote and one ordinary reaction for this actor.
-- Consume the real contribution, including an earlier projected kind, exactly
-- once. A missing clear or a later older event cannot subtract a second vote.
WITH removed AS (
  DELETE FROM content.reaction_contribution
  WHERE route=:route::integer AND target_id=:target_id::uuid AND actor_account_id=:account_id::uuid
  RETURNING kind
), memberships AS (
  DELETE FROM content.subject_reactor
  WHERE route=:route::integer AND subject_id=:target_id::uuid AND actor_account_id=:account_id::uuid
  RETURNING kind
), counted AS (
  UPDATE content.reaction_count c SET count=c.count-1
  FROM removed r WHERE c.route=:route::integer AND c.target_id=:target_id::uuid
    AND c.source_partition=:source::integer AND c.kind=r.kind
  RETURNING c.kind
), totals AS (
  UPDATE content.reaction_total t SET count=t.count-1
  FROM counted c WHERE t.route=:route::integer AND t.target_id=:target_id::uuid AND t.kind=c.kind
  RETURNING t.kind
)
SELECT (SELECT count(kind) FROM removed)=(SELECT count(*) FROM totals)
         AND NOT EXISTS (SELECT FROM memberships m WHERE NOT EXISTS (SELECT FROM removed r WHERE m.kind=r.kind)) AS valid,
       EXISTS(SELECT FROM removed) OR EXISTS(SELECT FROM memberships) AS changed;
