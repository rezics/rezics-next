WITH origin AS (
  SELECT :partition::integer AS partition_no, :epoch::integer AS epoch, :position::text::bigint AS position
)
SELECT 1 FROM origin
JOIN core.partition AS home USING (partition_no, epoch)
JOIN core.consumer_checkpoint AS checkpoint USING (partition_no, epoch)
WHERE home.write_state = 'active' AND checkpoint.consumer = 'semantic_links' AND checkpoint.position < origin.position
FOR SHARE OF checkpoint NOWAIT LIMIT 1;
