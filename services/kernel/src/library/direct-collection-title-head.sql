-- The source and installation must still own the ready order. Maintenance
-- can advance the change stamp without revising the ordered keys.
SELECT build::text AS build, revision::text AS revision, lineage, stamp::text AS stamp
FROM library.collection_title_index
WHERE (route,collection_id)=(:route::integer,:collection_id::uuid)
  AND owner_account_id=:owner_id::uuid AND generation=:generation::uuid
  AND basis=:basis::text AND format=:format::text AND state='ready'
LIMIT 1;
