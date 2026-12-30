-- Seek raw keys before authorization. An empty page can have a continuation.
WITH page AS MATERIALIZED (
  (SELECT id FROM openings.venue
   WHERE :view::text='directory' AND :subject::nullable(uuid) IS NULL AND route=0 AND id<:after
     AND listed AND NOT retired AND owner_id IS NOT NULL
   ORDER BY id DESC LIMIT 21)
  UNION ALL
  (SELECT venue_id FROM openings.subject
   WHERE :view='directory' AND route=0 AND subject_id=:subject::nullable(uuid) AND venue_id<:after
   ORDER BY venue_id DESC LIMIT 21)
  UNION ALL
  (SELECT id FROM openings.venue
   WHERE :view='hosting' AND route=0 AND owner_id=:account_id AND id<:after
   ORDER BY id DESC LIMIT 21)
  UNION ALL
  (SELECT venue_id FROM openings.intent
   WHERE member AND :view IN ('mine','inbox') AND route=0 AND account_id=:account_id AND venue_id<:after
   ORDER BY venue_id DESC LIMIT 21)
)
SELECT v.id, v.owner_id, v.version, v.listed, v.retired, v.definition, v.current_round,
       i.intent_id IS NOT NULL AND i.booking IS NULL AS requested, i.booking IS NOT NULL AS booked,
       i.available IS NULL AS unanswered, i.invited IS NOT NULL AND i.accepted IS NULL AS pending,
       (i.preferences->>'until')::float8 AS expires
FROM page p
JOIN openings.venue v ON v.route=0 AND v.id=p.id
LEFT JOIN openings.intent i ON i.route=0 AND i.venue_id=p.id AND i.account_id=:account_id
ORDER BY p.id DESC;
