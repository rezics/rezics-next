-- One primary-key seek in the viewer's partition for every target on this page.
SELECT requested.target_id AS "targetId", slot.target_kind AS "targetKind", slot.kind
FROM unnest(:target_ids::uuid[], :target_kinds::text[]) AS requested(target_id, target_kind)
CROSS JOIN LATERAL (
  SELECT stored.target_kind, stored.kind
  FROM content.reaction AS stored
  WHERE stored.route = :route::integer
    AND stored.actor_account_id = :actor_id::uuid
    AND stored.target_id = requested.target_id
    AND stored.target_kind = requested.target_kind
  ORDER BY stored.is_vote DESC
  LIMIT 1
) AS slot;
