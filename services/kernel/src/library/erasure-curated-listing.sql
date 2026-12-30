WITH dropped AS (
DELETE FROM library.collection_listing_history
WHERE route=:route::integer AND collection_id=:collection_id::uuid AND curator_account_id=:account_id::uuid
RETURNING true AS removed
)
SELECT * FROM dropped LIMIT 1;
