-- The serializable command protects the negative probes even for concurrent A→B and B→C.
-- A duplicate cannot itself be canonical and a canonical report cannot point to a duplicate.
INSERT INTO content.discussion_link (route, realm_id, source_id, target_id, duplicate, link_id)
SELECT :route::integer, :realm_id::uuid, :source_id::uuid, :target_id::uuid, :duplicate::boolean, :link_id::uuid
WHERE NOT :duplicate::boolean OR (
  NOT EXISTS (
    SELECT 1 FROM content.discussion_link
    WHERE route = :route::integer AND realm_id = :realm_id::uuid AND duplicate AND target_id = :source_id::uuid
  ) AND NOT EXISTS (
    SELECT 1 FROM content.discussion_link
    WHERE route = :route::integer AND realm_id = :realm_id::uuid AND duplicate AND source_id = :target_id::uuid
  )
)
ON CONFLICT DO NOTHING;
