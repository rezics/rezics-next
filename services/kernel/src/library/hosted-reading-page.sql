WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :account_id::uuid AS account_id,
         :after_sequence::nullable(bigint) AS after_sequence,
         :after_subject_id::nullable(uuid) AS after_subject_id,
         :limit::integer AS page_limit
), scoped AS NOT MATERIALIZED (
  SELECT r.*
  FROM library.hosted_reading AS r, input
  WHERE r.route = input.route AND r.account_id = input.account_id
), candidates AS (
  -- Mixed sort directions require two disjoint ranges on a continuation.
  (SELECT * FROM scoped WHERE (SELECT after_sequence FROM input) IS NULL
   ORDER BY activity_sequence DESC, subject_id ASC LIMIT (SELECT page_limit FROM input))
  UNION ALL
  (SELECT * FROM scoped WHERE activity_sequence = (SELECT after_sequence FROM input)
     AND subject_id > (SELECT after_subject_id FROM input)
   ORDER BY activity_sequence DESC, subject_id ASC LIMIT (SELECT page_limit FROM input))
  UNION ALL
  (SELECT * FROM scoped WHERE activity_sequence < (SELECT after_sequence FROM input)
   ORDER BY activity_sequence DESC, subject_id ASC LIMIT (SELECT page_limit FROM input))
)
SELECT subject_id,
       catalogue_id,
       publication_revision_id,
       occurrence_id,
       body_language,
       target_post_id,
       target_revision_id,
       encode(target_sha256, 'hex') AS target_sha256,
       document_block_id,
       document_offset,
       revision::text AS revision,
       activity_sequence::text AS activity_sequence,
       to_char(changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS activity_at
FROM candidates
-- The cursor is numeric even though its wire representation is text.
ORDER BY candidates.activity_sequence DESC, subject_id ASC
LIMIT (SELECT page_limit FROM input);
