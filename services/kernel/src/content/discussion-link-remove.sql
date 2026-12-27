DELETE FROM content.discussion_link
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND source_id = :source_id::uuid AND target_id = :target_id::uuid AND link_id = :link_id::uuid;
