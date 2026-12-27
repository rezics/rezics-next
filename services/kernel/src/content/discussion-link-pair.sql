SELECT link_id, source_id, target_id, duplicate
FROM content.discussion_link
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND LEAST(source_id, target_id) = :lower_id::uuid
  AND GREATEST(source_id, target_id) = :upper_id::uuid
LIMIT 1;
