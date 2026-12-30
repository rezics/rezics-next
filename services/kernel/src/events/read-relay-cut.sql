-- Start a full scan with one snapshot and the exact lag versions in request order.
SELECT pg_current_snapshot()::text AS snapshot, statement_timestamp()::text AS observed_at,
       (SELECT revision::text FROM core.relay_checkpoint_reset WHERE singleton) AS revision,
       ARRAY(
         SELECT (SELECT lag.observed_at::text FROM core.consumer_lag AS lag WHERE lag.consumer = r.consumer)
         FROM unnest(:consumers::text[]) WITH ORDINALITY AS r(consumer, ordinal)
         ORDER BY r.ordinal
       ) AS expected_ats;
