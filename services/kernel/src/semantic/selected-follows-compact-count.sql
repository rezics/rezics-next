WITH slot AS MATERIALIZED (
  SELECT :route::integer AS route, :holder::uuid AS holder, :slot::uuid AS id
)
SELECT CASE WHEN (
  SELECT operation FROM semantic.fact
  WHERE route = slot.route AND subject_id = slot.holder AND slot_id = slot.id
  ORDER BY log_seq DESC LIMIT 1
) = 'expand' THEN 0 ELSE (
  SELECT count(*)::integer FROM (
    SELECT 1 FROM semantic.fact
    WHERE route = slot.route AND subject_id = slot.holder AND slot_id = slot.id
    ORDER BY log_seq DESC LIMIT :fetch_rows::integer
  ) compact
) END AS compact_rows
FROM slot;
