INSERT INTO content.publication_policy_choice AS entry (route, board_id, thread_id, choice_id, created_at)
SELECT :route::integer, :board_id::uuid, :thread_id::uuid, value, :created_at::timestamptz
FROM unnest(:choices::uuid[]) AS choice(value)
ON CONFLICT (route, board_id, thread_id, choice_id) DO UPDATE SET created_at = EXCLUDED.created_at
WHERE entry.created_at IS DISTINCT FROM EXCLUDED.created_at;
