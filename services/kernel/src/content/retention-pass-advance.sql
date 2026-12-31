-- A late result cannot overwrite a concurrent page or reopen a completed pass.
WITH advanced AS (
  UPDATE content.retention_pass
     SET version = version + 1,
         cutoff = CASE WHEN :complete::boolean THEN NULL ELSE cutoff END,
         frontier = CASE WHEN :complete::boolean THEN '{}'::jsonb ELSE :frontier::jsonb END
   WHERE family = :family::text AND version = :version::text::bigint
  RETURNING true AS moved
)
SELECT moved FROM advanced LIMIT 1;
