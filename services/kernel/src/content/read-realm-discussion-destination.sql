SELECT board_id, recorded_transaction_id
FROM content.board
WHERE route = :route::integer
  AND realm_id = :realm_id::uuid
  AND purpose = 'discussion'
  AND subject_id IS NULL;
