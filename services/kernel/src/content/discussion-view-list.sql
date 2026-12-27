SELECT view_id, name, realm_id, board_id, selection, revision, supports_alerts, enrolled_at IS NOT NULL AS subscribed
FROM content.discussion_view
WHERE route = :route::integer AND account_id = :owner::uuid
ORDER BY slot LIMIT 20;
