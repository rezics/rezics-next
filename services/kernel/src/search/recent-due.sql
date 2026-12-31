-- The oldest expired key selects a home even when most partitions are empty.
SELECT partition_no FROM search.recent_search
WHERE expires_at<=:cutoff::timestamptz
ORDER BY expires_at,partition_no LIMIT 1;
