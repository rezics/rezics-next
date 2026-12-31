WITH candidate AS MATERIALIZED (
  SELECT partition_no, source_id, identity_epoch FROM commerce.subject_offer_work
  WHERE next_run <= statement_timestamp()
  ORDER BY next_run, partition_no, source_id, identity_epoch
  LIMIT 1
), due AS MATERIALIZED (
  SELECT w.partition_no, w.source_id, w.identity_epoch FROM candidate c
  JOIN commerce.subject_offer_work w USING (partition_no, source_id, identity_epoch)
  WHERE w.next_run <= statement_timestamp()
  FOR UPDATE OF w SKIP LOCKED
), claimed AS (
  UPDATE commerce.subject_offer_work w
  SET next_run = statement_timestamp() + interval '30 seconds', lease = gen_random_uuid()
  FROM due d WHERE (w.partition_no, w.source_id, w.identity_epoch) = (d.partition_no, d.source_id, d.identity_epoch)
  RETURNING w.*
)
SELECT partition_no AS home, source_id::text AS source, identity_epoch::text AS "identityEpoch",
       wake_position::text AS position, terminal_slot AS slot, after_offer::text AS "afterOffer", lease::text AS lease
FROM claimed LIMIT 1;
