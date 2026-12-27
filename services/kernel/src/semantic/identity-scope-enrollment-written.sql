-- Each dependency must have been changed in this command, even on a summary write.
SELECT requested.original
FROM unnest(:originals::uuid[]) AS requested(original)
JOIN LATERAL (
  SELECT 1
  FROM semantic.identity_scope_forward f
  WHERE f.partition_no=:partition_no AND f.source_key=:source_key AND f.scope_id=:scope_id
    AND f.registration=:registration AND f.dependency=requested.original::text
    AND f.original=requested.original AND f.xmin=pg_current_xact_id()::xid
  LIMIT 1
) AS written ON true
