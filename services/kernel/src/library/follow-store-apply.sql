WITH args AS (
  SELECT :account_id::uuid AS account_id,
         :target_id::uuid AS target_id,
         :target_type::text AS target_type,
         NULLIF(:account_kind::text, '') AS account_kind,
         :page_subscribed::nullable(boolean) AS page_subscribed,
         :state::text AS state,
         :reason::text AS reason,
         :time::timestamptz AS time,
         :transaction_id::uuid AS transaction_id,
         :intent::text AS intent
)
INSERT INTO library.follow (
  route, account_id, target_id, target_type, target_account_kind, audience, page_subscribed, state, reason, created_at, updated_at, transaction_id
) SELECT :route::integer, account_id, target_id, target_type, account_kind, :audience::text, COALESCE(page_subscribed, false), state, reason, time, time, transaction_id
  FROM args
ON CONFLICT (route, account_id, target_id) DO UPDATE
SET target_account_kind = EXCLUDED.target_account_kind,
    audience = CASE WHEN library.follow.state = 'following' AND EXCLUDED.state = 'following'
                    THEN library.follow.audience ELSE EXCLUDED.audience END,
    page_subscribed = COALESCE((SELECT page_subscribed FROM args), library.follow.page_subscribed),
    state = EXCLUDED.state,
    reason = EXCLUDED.reason,
    updated_at = EXCLUDED.updated_at,
    transaction_id = EXCLUDED.transaction_id
WHERE library.follow.target_type = EXCLUDED.target_type
  AND (SELECT intent FROM args) <> 'implied'
  AND (library.follow.state, library.follow.reason, library.follow.page_subscribed)
      IS DISTINCT FROM (EXCLUDED.state, EXCLUDED.reason, COALESCE((SELECT page_subscribed FROM args), library.follow.page_subscribed))
RETURNING true AS changed;
