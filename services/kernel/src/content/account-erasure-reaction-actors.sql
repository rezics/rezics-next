-- The source account lock serializes each delivery with a tombstone. Once a
-- terminal actor's reverse index is empty, an older projection cannot refill it.
SELECT a.account_id::text AS actor_id,a.state='deleted' AS deleted
FROM unnest(:routes::integer[],:actors::uuid[]) AS i(route,id)
JOIN access.account a ON a.route=i.route AND a.account_id=i.id
ORDER BY a.route,a.account_id FOR SHARE OF a;
