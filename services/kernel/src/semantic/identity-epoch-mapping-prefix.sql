-- Lookahead belongs to the prefix. A redirect can require its terminal anywhere
-- in this same window, so resolve the rest on this snapshot, without rereading the prefix.
WITH head AS MATERIALIZED (
  SELECT *
  FROM semantic.identity_epoch_mapping_sources(
    (:originals::uuid[])[1:(:width::integer)], (:routes::integer[])[1:(:width::integer)]
  )
), span AS MATERIALIZED (
  SELECT CASE WHEN count(*)=:width::integer AND count(*) FILTER (
    WHERE (h.mapping).original=h.subject_id AND (h.mapping).terminal=h.subject_id AND h.current_target IS NULL
  )=:width::integer THEN :width::integer ELSE cardinality(:originals::uuid[]) END AS checked
  FROM head h
)
SELECT h.*,s.checked FROM head h CROSS JOIN span s
UNION ALL
SELECT t.*,s.checked FROM span s
CROSS JOIN LATERAL semantic.identity_epoch_mapping_sources(
  (:originals::uuid[])[(:width::integer+1):s.checked], (:routes::integer[])[(:width::integer+1):s.checked]
) t
WHERE s.checked>:width::integer;
