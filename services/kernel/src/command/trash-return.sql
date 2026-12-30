-- Rotate the single-use reference and record the exact episode atomically.
WITH returned AS (
    UPDATE core.trash_item
    SET ticket=gen_random_uuid(),listed_at=nextval('core.trash_order'),cleared_at=NULL,
        restore_until=:at::text::timestamptz+interval '720 hours'
    WHERE route=:route::integer AND owner_id=:owner::uuid AND ticket=:ticket::uuid
      AND COALESCE(cleared_at,restore_until)<=:at::text::timestamptz
    RETURNING route,owner_id,kind,resource_id,deletion_id
)
INSERT INTO core.trash_recovery(route,owner_id,actor_id,ticket,reason,recorded_at,kind,resource_id,deletion_id)
SELECT route,owner_id,:actor::uuid,:ticket::uuid,:reason::text,:at::text::timestamptz,kind,resource_id,deletion_id
FROM returned;
