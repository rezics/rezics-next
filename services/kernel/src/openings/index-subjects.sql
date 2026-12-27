WITH subjects AS MATERIALIZED (
  SELECT DISTINCT unnest(:subjects::uuid[]) AS subject_id
), removed AS (
  DELETE FROM openings.subject
  WHERE route=0 AND venue_id=:id AND subject_id NOT IN (SELECT subject_id FROM subjects)
)
INSERT INTO openings.subject (venue_id, subject_id)
SELECT :id, subject_id FROM subjects
ON CONFLICT DO NOTHING;
