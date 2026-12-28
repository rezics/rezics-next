-- Match only the already admitted page. Custody provenance and current holder stay private.
SELECT COALESCE((item.release_source ->> 'packageId') || ' · ' || (item.release_source ->> 'releaseId'),
                item.definition_id, requested.item_id) AS "itemName", asset.scale
FROM unnest(:items::text[], :assets::text[]) WITH ORDINALITY AS requested(item_id, asset_id, ordinal)
JOIN economy.asset asset ON asset.book_id = :book AND asset.asset_id = requested.asset_id
LEFT JOIN economy.market_item item ON item.home_id = :home AND item.item_id = requested.item_id
ORDER BY requested.ordinal;
