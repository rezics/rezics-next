SELECT counters.key AS metric, sum(counters.value::bigint)::text AS amount
FROM library.reading_total_shard AS shard
CROSS JOIN LATERAL jsonb_each_text(shard.totals) AS counters
WHERE shard.route = :route::integer AND shard.subject_id = :subject_id::uuid
GROUP BY counters.key;
