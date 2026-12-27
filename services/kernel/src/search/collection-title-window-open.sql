-- Every visit has at most one active window. An older position supplies only
-- the comparison key for atomic replacement, never progress for this page.
WITH current_slot AS MATERIALIZED (
  SELECT episode, version::text AS version,
         (title_page=:page::bytea AND expires_at>clock_timestamp()) AS resumed,
         complete, checkpoint, watermark, title_locators, result_count
  FROM search.collection_visit
  WHERE partition_no=0 AND binding=:binding::bytea AND NOT retired AND title_page IS NOT NULL
  LIMIT 1
)
SELECT episode, version, resumed,
       CASE WHEN resumed THEN complete END AS ready,
       CASE WHEN resumed THEN checkpoint END AS after,
       CASE WHEN resumed THEN watermark END AS watermark,
       CASE WHEN resumed THEN title_locators END AS locators,
       CASE WHEN resumed THEN result_count END AS count
FROM current_slot;
