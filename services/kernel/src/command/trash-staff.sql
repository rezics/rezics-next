SELECT route,owner_id AS "ownerId",kind,resource_id AS id,parent_id AS "parentId",
       deleted_at::text AS "deletedAt",deletion_id AS "deletionId",restore_until::text AS "restoreUntil",
       cleared_at::text AS "clearedAt",ticket,COALESCE(cleared_at,restore_until)::text AS position
FROM core.trash_item
WHERE owner_id=:owner::uuid AND listed_at<=:ceiling::text::bigint
  AND COALESCE(cleared_at,restore_until)<=:at::text::timestamptz
  AND (COALESCE(cleared_at,restore_until),ticket)<(:position::text::timestamptz,:ticket::uuid)
ORDER BY COALESCE(cleared_at,restore_until) DESC,ticket DESC
LIMIT :take::integer;
