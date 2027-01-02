-- A type family can span many catalogue entries. Limit the seek under each type before merging.
-- The caller admits up to 16 types and pays for at most 17 raw IDs per type, including the lookahead.
SELECT page.subject_id::text AS id, family.ordinality::integer AS ordinal
FROM unnest(:type_ids::text[]) WITH ORDINALITY AS family(type, ordinality)
CROSS JOIN LATERAL (
  SELECT s.subject_id
  FROM semantic.subject s
  WHERE md5(s.type) = md5(family.type) AND s.type = family.type AND s.subject_id > :after_id::uuid
  ORDER BY s.subject_id
  LIMIT :width::integer
) AS page
ORDER BY page.subject_id
LIMIT :width::integer;
