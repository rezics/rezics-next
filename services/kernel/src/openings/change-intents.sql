INSERT INTO openings.intent AS i
  (venue_id, host_id, account_id, intent_id, preferences, submitted_at, excluded, available, invited, accepted, booking)
SELECT :id, :host_id, p.*
FROM jsonb_to_recordset(:changes::jsonb) AS p(
  account_id uuid, intent_id uuid, preferences jsonb, submitted_at bigint, excluded bigint[],
  available uuid[], invited uuid, accepted boolean, booking uuid
)
ON CONFLICT (route, venue_id, account_id) DO UPDATE
SET member=true,intent_id=EXCLUDED.intent_id, preferences=EXCLUDED.preferences, submitted_at=EXCLUDED.submitted_at,
    excluded=EXCLUDED.excluded, available=EXCLUDED.available, invited=EXCLUDED.invited,
    accepted=EXCLUDED.accepted, booking=EXCLUDED.booking;
