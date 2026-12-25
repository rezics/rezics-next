SELECT namespace_id,path,family,target_id,zone_key,is_primary,revision,retired
FROM paths.binding WHERE route=:route AND namespace_id=:namespace_id AND NOT retired
AND family=:family AND target_id=:target_id AND zone_key=:zone_key
AND is_primary=:is_primary AND path>=:lower_bound AND path<:upper_bound AND path>:after_name
ORDER BY path LIMIT :max_count::integer;
