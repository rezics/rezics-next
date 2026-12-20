WITH incoming AS MATERIALIZED (
  SELECT * FROM unnest(:actor_ids::uuid[], :kinds::text[]) AS r(actor_id, kind)
  ORDER BY r.actor_id
)
INSERT INTO content.subject_reactor AS reactor (route, subject_id, actor_account_id, kind)
SELECT :route::integer, :subject_id::uuid, r.actor_id, r.kind
FROM incoming r
ORDER BY r.actor_id
ON CONFLICT (route, subject_id, actor_account_id, is_vote) DO UPDATE
SET kind = EXCLUDED.kind;
