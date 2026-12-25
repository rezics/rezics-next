SELECT path FROM paths.binding WHERE route=:route AND namespace_id=:namespace_id
AND family=:family AND target_id=:target_id AND zone_key=:zone_key AND NOT retired AND NOT is_primary
ORDER BY path LIMIT 1;
