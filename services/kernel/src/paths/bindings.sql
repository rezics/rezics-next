SELECT namespace_id,path,family,target_id,zone_key,is_primary,revision,retired
FROM paths.binding WHERE route=:route AND namespace_id=:namespace_id AND NOT retired
AND path>=:lower_bound AND path<:upper_bound AND path>:after_name
ORDER BY path LIMIT :max_count::integer;
