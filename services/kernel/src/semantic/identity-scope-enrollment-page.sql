SELECT original, directory_home, directory_generation, directory_group,
       (dependency=original::text AND dependency_home IS NULL AND sending_known AND NOT directory_reroute) AS eligible
FROM semantic.identity_scope_forward
WHERE partition_no=:partition_no AND source_key=:source_key AND scope_id=:scope_id
  AND registration=:registration AND ticket IS NULL
ORDER BY dependency
LIMIT :width::integer
