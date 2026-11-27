SELECT EXISTS (
  SELECT 1 FROM access.standing_parent_installation
  WHERE route = :route::integer AND resource_id = :resource_id::uuid AND actions = :actions::text[]
) AS installed;
