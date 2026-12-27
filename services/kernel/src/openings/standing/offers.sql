-- Apply the page boundary before checking membership, live status or conflicts.
WITH page AS MATERIALIZED (
  SELECT venue_id FROM openings.standing_offer
  WHERE route=0 AND subject_id=:subject_id AND region_key=:region_key AND version_key=:version_key
    AND venue_id<:after
  ORDER BY venue_id DESC LIMIT 21
)
SELECT v.id, v.owner_id, v.version, v.listed, v.retired, v.definition, v.current_round,
       i.intent_id IS NOT NULL AND i.booking IS NULL AS requested,
       i.booking IS NOT NULL AS booked,
       (SELECT count(*) FROM openings.intent p
        WHERE p.route=0 AND p.venue_id=v.id AND p.intent_id IS NOT NULL
          AND (p.booking IS NOT NULL OR p.preferences->>'until' IS NULL
            OR (p.preferences->>'until')::bigint>:now::bigint)) >= :cohort_limit::integer AS is_full
FROM page
JOIN openings.venue v ON v.route=0 AND v.id=page.venue_id
LEFT JOIN openings.intent i ON i.route=0 AND i.venue_id=v.id AND i.account_id=:account_id
ORDER BY v.id DESC;
