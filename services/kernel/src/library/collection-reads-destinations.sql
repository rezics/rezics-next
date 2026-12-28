-- Up to two matching presentation choices and a mixed choice can come from beyond the
-- first recent page. Leave at least one recent row as a real continuation anchor.
WITH eligible AS NOT MATERIALIZED (
  SELECT c.collection_id AS id, c.curator_account_id AS "curatorAccountId", c.title,
         c.description, c.visibility, c.capabilities, c.presentation_kind AS "presentationKind",
         c.cover_media_id AS "coverMediaId", c.source_generation::text AS "sourceGeneration",
         c.membership_kind AS "membershipKind", c.builtin_kind AS "builtinKind", c.revision,
         c.member_count AS "memberCount", c.order_epoch AS "orderEpoch",
         c.created_at::text AS "createdAt", c.updated_at::text AS "updatedAt",
         c.updated_at AS stamp
  FROM library.collection AS c
  WHERE c.route = :route::integer AND c.curator_account_id = :curator_account_id::uuid
    AND c.state = 'active' AND c.builtin_kind IS NULL AND c.membership_kind = 'curated'
),
suggestions AS MATERIALIZED (
  (SELECT eligible.*, 0 AS priority FROM eligible
   WHERE coalesce(left("presentationKind", 129), '') COLLATE "C" = :preferred::text
   ORDER BY stamp DESC, id DESC LIMIT 2)
  UNION ALL
  (SELECT eligible.*, 1 AS priority FROM eligible
   WHERE coalesce(left("presentationKind", 129), '') COLLATE "C" = ''
   ORDER BY stamp DESC, id DESC LIMIT 1)
  ORDER BY priority, stamp DESC, id DESC
  LIMIT :suggestions::integer
),
recent AS MATERIALIZED (
  SELECT eligible.*, 2 AS priority FROM eligible
  WHERE (stamp, id) < (CASE WHEN :has_cursor::boolean THEN :after_updated_at::timestamptz ELSE 'infinity'::timestamptz END, :after_id::uuid)
  ORDER BY stamp DESC, id DESC
  LIMIT :limit::integer + 3
),
candidates AS (
  SELECT * FROM suggestions
  UNION ALL
  SELECT * FROM recent
  WHERE id <> ALL(:excluded::uuid[]) AND id NOT IN (SELECT id FROM suggestions)
)
SELECT id, "curatorAccountId", title, description, visibility, capabilities, "presentationKind", "coverMediaId",
       "sourceGeneration", "membershipKind", "builtinKind", revision, "memberCount", "orderEpoch",
       "createdAt", "updatedAt", priority < 2 AS promoted,
       COALESCE(to_char(stamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), '') AS "updatedAtExact"
FROM candidates
ORDER BY priority, stamp DESC, id DESC
LIMIT :limit::integer;
