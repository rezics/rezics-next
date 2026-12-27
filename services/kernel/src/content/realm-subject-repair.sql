-- Reserve one page before contacting any native owner. A full page freezes
-- its upper bound. A failed or superseded key waits until the next pass.
WITH cursor AS MATERIALIZED (
  SELECT after_thread, COALESCE(through_thread, (
    SELECT thread_id FROM content.realm_subject_pending ORDER BY thread_id DESC LIMIT 1
  )) AS high
  FROM content.realm_subject_repair WHERE singleton FOR UPDATE
), page AS MATERIALIZED (
  SELECT pending.thread_id
  FROM content.realm_subject_pending pending
  WHERE pending.thread_id > (SELECT after_thread FROM cursor)
    AND pending.thread_id <= (SELECT high FROM cursor)
  ORDER BY pending.thread_id LIMIT 9
), reserved AS MATERIALIZED (
  SELECT thread_id FROM page ORDER BY thread_id LIMIT 8
), advanced AS (
  UPDATE content.realm_subject_repair SET
    after_thread = CASE WHEN (SELECT count(*) FROM page) > 8 THEN
      (SELECT thread_id FROM reserved ORDER BY thread_id DESC LIMIT 1)
      ELSE '00000000-0000-0000-0000-000000000000'::uuid END,
    through_thread = CASE WHEN (SELECT count(*) FROM page) > 8 THEN (SELECT high FROM cursor) END
  WHERE singleton RETURNING singleton
)
SELECT thread_id FROM reserved, advanced ORDER BY thread_id;
