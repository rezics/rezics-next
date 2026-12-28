-- Seek each requested grain independently. Even a prefix-only request merges
-- at most four bounded ranges before it reads any definition or lifecycle row.
WITH args AS NOT MATERIALIZED (
  SELECT lower(normalize(:prefix::text, NFKC)) COLLATE "C" AS prefix
), page AS MATERIALIZED (
  SELECT head.*
  FROM args CROSS JOIN unnest(:grains::text[]) AS requested(grain)
  CROSS JOIN LATERAL (
    SELECT h.question_id, h.grain, h.label, h.revision,
           left(lower(normalize(h.label, NFKC)), 64) COLLATE "C" AS name_key
    FROM rating.question_label_head h
    WHERE h.realm_id = :realm_id::uuid AND h.grain = requested.grain AND h.selectable
      AND (left(lower(normalize(h.label, NFKC)), 64) COLLATE "C", h.question_id)
          > (coalesce(:after_name::nullable(text), args.prefix) COLLATE "C", :after_id::uuid)
      AND left(lower(normalize(h.label, NFKC)), 64) COLLATE "C" < args.prefix || repeat(chr(1114111), 65)
    ORDER BY name_key, h.question_id
    LIMIT (:limit::integer + 1)
  ) head
  ORDER BY head.name_key, head.question_id
  LIMIT (:limit::integer + 1)
)
SELECT definition.*, page.label AS "presentationLabel", page.revision AS "labelRevision", page.name_key AS "sortKey"
FROM page
CROSS JOIN LATERAL (
  SELECT q.id, q.realm_id AS "realmId", q.meaning, q.revision, q.label, q.grain,
         q.minimum_units AS "minimumUnits", q.maximum_units AS "maximumUnits", q.step_units AS "stepUnits",
         COALESCE(l.state, 'active') AS "lifecycleState", COALESCE(l.revision, 1) AS "lifecycleRevision"
  FROM rating.question q
  LEFT JOIN rating.question_lifecycle l ON l.question_id = q.id
  WHERE q.id = page.question_id AND q.realm_id = :realm_id::uuid AND q.grain = page.grain
  LIMIT 1
) definition
ORDER BY page.name_key, page.question_id;
