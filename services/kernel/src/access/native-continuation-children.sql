-- unbound: at most one raw page of child IDs and the first leftover per
-- indexed continuation prefix. The delete guard still requires zero children.
SELECT EXISTS (
  SELECT FROM access.committed_continuation_entry
  WHERE route=:route::integer AND continuation_id=:continuation_id::uuid AND erasure_row_id<>ALL(:entries::uuid[])
) OR EXISTS (
  SELECT FROM access.committed_continuation_completion
  WHERE route=:route::integer AND continuation_id=:continuation_id::uuid AND erasure_row_id<>ALL(:completions::uuid[])
) OR EXISTS (
  SELECT FROM access.operator_fence_page
  WHERE route=:route::integer AND continuation_id=:continuation_id::uuid AND erasure_row_id<>ALL(:pages::uuid[])
) AS pending;
