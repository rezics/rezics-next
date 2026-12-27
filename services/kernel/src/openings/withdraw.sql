WITH cleared AS (
  UPDATE openings.intent SET intent_id=NULL, preferences=NULL, submitted_at=NULL, excluded='{}',
    available=NULL, invited=NULL, accepted=NULL
  WHERE route=0 AND venue_id=:id AND account_id=:account_id AND intent_id=:intent_id AND booking IS NULL
    AND EXISTS (SELECT 1 FROM openings.seat WHERE route=0 AND venue_id=:id AND account_id=:account_id)
  RETURNING account_id
)
DELETE FROM openings.intent
WHERE route=0 AND venue_id=:id AND account_id=:account_id AND intent_id=:intent_id AND booking IS NULL
  AND NOT EXISTS (SELECT 1 FROM cleared);
