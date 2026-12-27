INSERT INTO content.publication_policy_choice (route, board_id, thread_id, choice_id, created_at)
SELECT :route::integer, :board_id::uuid, :thread_id::uuid, value, :created_at::timestamptz
FROM unnest(:choices::uuid[]) AS choice(value);
