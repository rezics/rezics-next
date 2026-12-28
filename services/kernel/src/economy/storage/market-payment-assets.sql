SELECT asset_id AS "assetId", scale
FROM economy.asset
WHERE book_id = :book AND transferable AND asset_id > :after
ORDER BY asset_id
LIMIT :take::integer;
