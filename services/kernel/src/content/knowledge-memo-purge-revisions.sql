-- One shared byte budget across the locked heads. Never return a body, digest or association.
WITH page AS MATERIALIZED (
  SELECT m.memo_id, r.revision_id FROM unnest(:ids::uuid[]) AS m(memo_id)
  CROSS JOIN LATERAL (
    SELECT revision_id FROM content.knowledge_memo_revision
    WHERE route = :route::integer AND memo_id = m.memo_id
    ORDER BY revision_id LIMIT :size::integer
  ) r
  LIMIT :size::integer
)
DELETE FROM content.knowledge_memo_revision r USING page
WHERE r.route = :route::integer AND r.memo_id = page.memo_id AND r.revision_id = page.revision_id;
