-- Reclaim at most the current cohort. Retain only the membership key if the
-- participant still has an immutable booking to visit through My requests.
WITH expired AS MATERIALIZED (
  SELECT i.account_id, EXISTS (
    SELECT 1 FROM openings.seat s
    WHERE s.route=0 AND s.venue_id=:id AND s.account_id=i.account_id
  ) AS has_history
  FROM openings.intent i
  WHERE i.route=0 AND i.venue_id=:id AND i.intent_id IS NOT NULL AND i.booking IS NULL
    AND (i.preferences->>'until')::bigint<=:now::bigint
), prompts AS (
  DELETE FROM openings.notice n USING expired e
  WHERE n.route=0 AND n.venue_id=:id AND n.account_id=e.account_id AND n.slot='participant'
), cleared AS (
  UPDATE openings.intent i SET intent_id=NULL, preferences=NULL, submitted_at=NULL, excluded='{}',
    available=NULL, invited=NULL, accepted=NULL
  FROM expired e
  WHERE i.route=0 AND i.venue_id=:id AND i.account_id=e.account_id AND e.has_history
)
DELETE FROM openings.intent i USING expired e
WHERE i.route=0 AND i.venue_id=:id AND i.account_id=e.account_id AND NOT e.has_history;
