-- The presence of a selection only schedules native disclosure. Never project this bit.
SELECT selected.thread_id
FROM unnest(:ids::uuid[], :routes::integer[]) AS requested(id, route)
CROSS JOIN LATERAL (
  SELECT t.thread_id FROM content.thread t
  WHERE t.route = requested.route AND t.thread_id = requested.id
    AND t.accepted_answer_post_id IS NOT NULL
  LIMIT 1
) AS selected;
