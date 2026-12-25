SELECT namespace_id,path,family,target_id,zone_key,is_primary,revision,retired
FROM paths.binding WHERE route=:route AND namespace_id=:namespace_id AND path=:path;
