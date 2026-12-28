-- unbound: the exact Subject and question prefix locates co-resident review routes, then native disclosure checks each home
SELECT candidate.subject_id, candidate.thread_id, candidate.revision_id
FROM jsonb_to_recordset(:keys::jsonb) AS selected(subject_id uuid, after_route integer, after_id uuid)
CROSS JOIN LATERAL (
  SELECT locator.subject_id, locator.route, locator.thread_id, locator.revision_id
  FROM content.review_question_locator AS locator
  WHERE locator.subject_id = selected.subject_id AND locator.question_id = :question_id::uuid
    AND (locator.route, locator.thread_id) > (selected.after_route, selected.after_id)
  ORDER BY locator.route, locator.thread_id
  LIMIT :take::integer
) AS candidate
ORDER BY candidate.subject_id, candidate.route, candidate.thread_id;
