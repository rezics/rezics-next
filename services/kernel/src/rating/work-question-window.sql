-- Seek once across the certified co-located caption index. The lookahead
-- supplies no metadata and the last consumed key is private even on a miss.
WITH args AS NOT MATERIALIZED (
  SELECT lower(normalize(:prefix::text, NFKC)) COLLATE "C" AS prefix
)
SELECT h.question_id AS id, h.realm_id AS "realmId",
       left(lower(normalize(h.label, NFKC)), 64) COLLATE "C" AS "sortKey"
FROM rating.question_label_head h CROSS JOIN args
WHERE h.selectable AND h.realm_id IS NOT NULL AND h.grain = 'work'
  AND (left(lower(normalize(h.label, NFKC)), 64) COLLATE "C", h.question_id)
      > (coalesce(:after_name::nullable(text), args.prefix) COLLATE "C", :after_id::uuid)
  AND left(lower(normalize(h.label, NFKC)), 64) COLLATE "C" < args.prefix || repeat(chr(1114111), 65)
ORDER BY "sortKey", h.question_id
LIMIT (:limit::integer + 1);
