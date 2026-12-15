WITH origin AS (
  SELECT :partition::integer AS partition_no, :epoch::integer AS epoch, :position::text::bigint AS position
)
SELECT 1 FROM origin
JOIN core.partition AS home USING (partition_no, epoch)
JOIN core.consumer_checkpoint AS checkpoint
  ON checkpoint.partition_no = origin.partition_no
  AND (checkpoint.epoch = origin.epoch OR (checkpoint.epoch IS NULL AND checkpoint.position = 0 AND origin.epoch = 1))
WHERE home.write_state = 'active' AND checkpoint.consumer = 'semantic_links' AND checkpoint.position < origin.position
FOR SHARE OF checkpoint NOWAIT LIMIT 1;
