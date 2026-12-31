-- A repeated continuation must not consume the next page, even while the
-- generation has more work. The relay supplies the native slot in log order.
WITH claimed AS (
  UPDATE rating.classification_ballot_actor
SET cleanup_epoch=:epoch::integer,cleanup_position=:position::text::bigint,cleanup_event_seq=:event_seq::integer
WHERE route=:route::integer AND actor_id=:actor_id::uuid AND generation=:generation::text::bigint
  AND cleanup_pending AND NOT tombstoned
  AND (cleanup_epoch,cleanup_position,cleanup_event_seq)<(:epoch::integer,:position::text::bigint,:event_seq::integer)
  RETURNING actor_id
)
SELECT actor_id FROM claimed LIMIT 1;
