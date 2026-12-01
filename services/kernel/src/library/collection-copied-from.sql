SELECT copied_from_collection_id AS id
FROM library.collection
WHERE route = :route AND collection_id = :id AND curator_account_id = :curator_account_id
  AND state = 'active' AND copied_from_collection_id IS NOT NULL
LIMIT 1;
