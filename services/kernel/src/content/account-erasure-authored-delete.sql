WITH removed AS (
  DELETE FROM content.author_item
  WHERE route = :route::integer AND author_account_id = :account_id::uuid
    AND item_kind = :item_kind::text AND item_id = :item_id::uuid
  RETURNING item_id
), retired AS (
  UPDATE content.account_erasure_progress
  SET authored_page = NULLIF(array_remove(authored_page, :item_id::uuid), '{}'::uuid[])
  WHERE route = :route::integer AND account_id = :account_id::uuid
    AND phase = 'authored' AND :item_kind::text = 'post' AND :item_id::uuid = ANY(authored_page)
  RETURNING :item_id::uuid AS item_id
)
SELECT item_id::text AS item_id FROM removed
UNION ALL
SELECT item_id::text AS item_id FROM retired;
