-- The close trigger retains the full request before detaching live scheduling state.
UPDATE openings.intent i SET intent_id=NULL,preferences=NULL,submitted_at=NULL,excluded='{}',
  available=NULL,invited=NULL,accepted=NULL,
  member=EXISTS (SELECT 1 FROM openings.seat s
    WHERE s.route=i.route AND s.venue_id=i.venue_id AND s.account_id=i.account_id)
WHERE i.route=0 AND i.venue_id=:id AND i.account_id=:account_id AND i.intent_id=:intent_id AND i.booking IS NULL;
