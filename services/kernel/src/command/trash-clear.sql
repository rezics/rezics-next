UPDATE core.trash_item SET cleared_at=:at::text::timestamptz
WHERE route=:route::integer AND owner_id=:owner::uuid AND ticket=:ticket::uuid
  AND cleared_at IS NULL AND restore_until>:at::text::timestamptz;
