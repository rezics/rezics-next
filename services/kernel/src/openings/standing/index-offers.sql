WITH targets AS MATERIALIZED (
  SELECT DISTINCT subject_id, region_key, version_key
  FROM jsonb_to_recordset(:targets::jsonb) AS t(subject_id uuid, region_key text, version_key text)
), removed AS (
  DELETE FROM openings.standing_offer o
  WHERE route=0 AND venue_id=:id
    AND NOT EXISTS (
      SELECT 1 FROM targets t
      WHERE t.subject_id=o.subject_id AND t.region_key=o.region_key AND t.version_key=o.version_key
    )
)
INSERT INTO openings.standing_offer (venue_id, subject_id, region_key, version_key)
SELECT :id, subject_id, region_key, version_key FROM targets
ON CONFLICT DO NOTHING;
