INSERT INTO content.publication_policy_choice AS entry (route, board_id, thread_id, choice_id, published_at)
SELECT :route::integer, :board_id::uuid, :thread_id::uuid, value, :published_at::timestamptz
FROM unnest(:choices::uuid[]) AS choice(value)
ON CONFLICT (route, board_id, thread_id, choice_id) DO UPDATE SET published_at = EXCLUDED.published_at
WHERE entry.published_at IS DISTINCT FROM EXCLUDED.published_at;
