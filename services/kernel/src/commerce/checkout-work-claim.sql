-- A leased head remains the only due job in its Session, even on process loss.
WITH candidates AS MATERIALIZED (
  SELECT trigger_key FROM commerce.checkout_work
  WHERE next_run <= statement_timestamp()
  ORDER BY next_run,ordinal LIMIT :capacity::integer
), due AS MATERIALIZED (
  SELECT w.trigger_key FROM candidates c JOIN commerce.checkout_work w USING (trigger_key)
  WHERE w.next_run <= statement_timestamp()
  FOR UPDATE OF w SKIP LOCKED
), claimed AS (
  UPDATE commerce.checkout_work w
  SET next_run = statement_timestamp() + interval '30 seconds', lease_id = gen_random_uuid()
  FROM due d WHERE w.trigger_key = d.trigger_key
  RETURNING w.trigger_key,w.lease_id,w.kind,w.intent,w.order_id,w.payload,w.session_lane,w.attempt
)
SELECT trigger_key AS key,lease_id AS lease,kind,intent,order_id AS "orderId",payload,
       session_lane AS lane,attempt FROM claimed;
