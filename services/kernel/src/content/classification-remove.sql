-- At most 32 desired keys can precede 33 obsolete ones. A larger corrupt
-- range keeps its ticket for another turn, even if the source is now empty.
DELETE FROM content.publication_policy_choice
WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid
  AND choice_id = ANY(ARRAY(
    SELECT c.choice_id FROM content.publication_policy_choice c
    WHERE c.route = :route::integer AND c.board_id = :board_id::uuid AND c.thread_id = :thread_id::uuid
      AND NOT (c.choice_id = ANY(:choices::uuid[]))
    ORDER BY c.choice_id LIMIT 33
  ));
