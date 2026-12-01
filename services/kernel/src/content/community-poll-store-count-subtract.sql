WITH reduced AS (
  UPDATE content.community_poll_count c SET count = c.count - 1
  WHERE c.route = :route::integer AND c.thread_id = :thread_id::uuid
    AND c.option_id = :option_id::uuid AND c.shard = :shard::smallint AND c.count > 0
  RETURNING c.shard
)
SELECT shard FROM reduced LIMIT 1;
