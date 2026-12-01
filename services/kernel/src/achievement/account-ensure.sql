-- unbound: exact Achievement account key.
INSERT INTO achievement.account (account_id) VALUES (:account_id::uuid) ON CONFLICT DO NOTHING;
