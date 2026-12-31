SELECT t.board_id, t.publication_place_id, t.author_account_id, t.first_post_id, t.question,
       t.classification_revision, t.classification_choices, t.classification_opening,
       t.accepted_answer_post_id, t.accepted_answer_revision_id,
       t.accepted_answer_revision_id IS NOT NULL AS has_selection,
       p.head_revision_id, r.subject_ids,
       CASE WHEN :term::text = '' THEN true
            WHEN strpos(lower(:headline::text), lower(:term::text)) > 0 THEN true
            ELSE strpos(lower(r.search_text), lower(:term::text)) > 0
       END AS text_matches,
       to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
       to_char(t.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM content.thread t
JOIN content.post p ON (p.route, p.thread_id, p.post_id) = (t.route, t.thread_id, t.first_post_id)
JOIN content.revision r ON (r.route, r.thread_id, r.post_id, r.revision_id) =
                            (p.route, p.thread_id, p.post_id, p.head_revision_id)
WHERE t.route = :route::integer AND t.thread_id = :thread_id::uuid
  AND NOT t.video_comment
  AND t.kind = 'discussion' AND t.visibility = 'published' AND t.availability = 'available'
  AND p.visibility = 'published' AND p.availability = 'available' AND NOT p.author_erased
  AND r.availability = 'available' AND p.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM content.post_revision_restriction rr
    WHERE rr.route = r.route AND rr.revision_id = r.revision_id AND rr.lifted_at IS NULL
  )
LIMIT 1;
