WITH done AS (
  UPDATE openings.attempt SET status=:status, resolved_at=:at::bigint
  WHERE route=0 AND venue_id=:id AND round_id=:round_id AND status='booked'
    AND (:status='cancelled' OR upper(slot)<=:at::bigint)
  RETURNING round_id
), released AS (
  DELETE FROM openings.activation
  WHERE route=0 AND venue_id=:id AND round_id=:round_id AND :status='cancelled' AND EXISTS (SELECT 1 FROM done)
), cancelled AS (
  UPDATE openings.seat SET cancelled=true
  WHERE route=0 AND venue_id=:id AND round_id=:round_id AND :status='cancelled' AND EXISTS (SELECT 1 FROM done)
), restored AS (
  UPDATE openings.intent SET booking=NULL,
    intent_id=CASE WHEN :status='cancelled' THEN intent_id END,
    preferences=CASE WHEN :status='cancelled' THEN preferences END,
    submitted_at=CASE WHEN :status='cancelled' THEN submitted_at END,
    excluded=CASE WHEN :status='cancelled' THEN excluded ELSE '{}' END
  WHERE route=0 AND venue_id=:id AND booking=:round_id AND EXISTS (SELECT 1 FROM done)
)
SELECT round_id FROM done;
