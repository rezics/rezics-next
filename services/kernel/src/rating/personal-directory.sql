-- Literal name range. The sentinel is longer than every indexed normalized key.
WITH args AS NOT MATERIALIZED (
  SELECT lower(normalize(:prefix::text, NFKC)) COLLATE "C" AS prefix
)
SELECT id, label, meaning, personal_state AS state, personal_lifecycle_revision AS "lifecycleRevision",
       left(lower(normalize(label, NFKC)), 64) COLLATE "C" AS "sortKey"
FROM rating.question CROSS JOIN args
WHERE personal AND owner_id = :owner_id::uuid AND personal_state = :state::text
  AND (left(lower(normalize(label, NFKC)), 64) COLLATE "C", id)
      > (coalesce(:after_name::nullable(text), args.prefix) COLLATE "C", :after_id::uuid)
  AND left(lower(normalize(label, NFKC)), 64) COLLATE "C" < args.prefix || repeat(chr(1114111), 65)
ORDER BY left(lower(normalize(label, NFKC)), 64) COLLATE "C", id
LIMIT 21;
