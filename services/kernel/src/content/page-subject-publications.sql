SELECT thread_id AS "threadId", published_at AS "sortAt"
FROM content.subject_thread
WHERE route = :route AND subject_id = :subject_id AND place_id = :place_id
  AND kind = :kind AND published_at IS NOT NULL;
