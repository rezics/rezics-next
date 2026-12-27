-- Only a still-current decision is a source. Never use a later answer or filing in its place.
SELECT t.board_id, t.publication_place_id, t.question, opening.post_id AS opening_id,
       t.accepted_answer_post_id, t.accepted_answer_revision_id, reply.author_account_id AS answer_author,
       t.status_since_revision, t.status_choice_id, t.classification_choices
FROM content.thread t
JOIN content.post opening ON (opening.route, opening.thread_id, opening.post_id) =
                             (t.route, t.thread_id, t.first_post_id)
LEFT JOIN content.post reply ON (reply.route, reply.thread_id, reply.post_id) =
                                (t.route, t.thread_id, t.accepted_answer_post_id)
WHERE t.route = :route::integer AND t.thread_id = :thread_id::uuid
  AND t.kind = 'discussion' AND t.availability = 'available' AND t.visibility IN ('published', 'protected')
  AND opening.visibility IN ('published', 'protected') AND opening.availability = 'available'
  AND opening.deleted_at IS NULL AND NOT opening.author_erased
  AND CASE WHEN :answer::boolean
    THEN t.answer_selection_id = :selection_id::uuid AND
       (t.accepted_answer_post_id IS NULL OR
        (reply.visibility IN ('published', 'protected') AND reply.availability = 'available'
         AND reply.deleted_at IS NULL AND NOT reply.author_erased))
    ELSE t.status_selection_id = :selection_id::uuid END
LIMIT 1;
