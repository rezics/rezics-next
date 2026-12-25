INSERT INTO paths.binding AS b (route,namespace_id,path,family,target_id,zone_key,is_primary)
VALUES (:route,:namespace_id,:path,:family,:target_id,:zone_key,:is_primary)
ON CONFLICT (route,namespace_id,path) DO UPDATE
SET retired=false,is_primary=excluded.is_primary,revision=b.revision+1
WHERE b.retired AND (b.family,b.target_id,b.zone_key)=(excluded.family,excluded.target_id,excluded.zone_key)
RETURNING revision;
