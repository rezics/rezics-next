SELECT account_id, intent_id, preferences, submitted_at::float8 AS submitted_at,
       excluded::float8[] AS excluded, available, invited, accepted, booking
FROM openings.intent
WHERE route=0 AND venue_id=:id AND account_id=:account_id AND intent_id IS NOT NULL;
