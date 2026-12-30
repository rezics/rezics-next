SELECT route,owner_id AS "ownerId",kind,resource_id AS id,parent_id AS "parentId",
       deleted_at::text AS "deletedAt",deletion_id AS "deletionId",restore_until::text AS "restoreUntil",
       cleared_at::text AS "clearedAt",ticket
FROM core.trash_item
WHERE owner_id=:owner::uuid AND ticket=:ticket::uuid
  AND CASE WHEN :staff::boolean THEN COALESCE(cleared_at,restore_until)<=:at::text::timestamptz
           ELSE cleared_at IS NULL AND restore_until>:at::text::timestamptz END
LIMIT 1 FOR UPDATE;
