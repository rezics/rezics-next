INSERT INTO core.consumer_checkpoint (partition_no, consumer)
SELECT :partition_no::integer, :consumer::text
FROM set_config('lock_timeout', '1ms', true)
ON CONFLICT (partition_no, consumer) DO NOTHING;
