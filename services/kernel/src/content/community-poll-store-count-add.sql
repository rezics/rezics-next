INSERT INTO content.community_poll_count AS c (route, thread_id, option_id, shard, count)
VALUES (:route::integer, :thread_id::uuid, :option_id::uuid, :shard::smallint, 1)
ON CONFLICT (route, thread_id, option_id, shard) DO UPDATE SET count = c.count + 1
RETURNING c.shard;
