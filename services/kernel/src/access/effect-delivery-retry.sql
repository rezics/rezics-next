-- Bounded exponential backoff with no permanent loss at the retry ceiling.
UPDATE access.effect_delivery
SET ready_at=clock_timestamp()+(1 << retries::integer)*interval '1 second',
    retries=least(9,retries+1)
WHERE partition_no=:partition_no::integer AND position=:position::bigint
  AND event_seq=:event_seq::integer AND consumer=:consumer::text
RETURNING partition_no;
