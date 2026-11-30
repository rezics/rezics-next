-- unbound: exact Achievement evidence identity.
INSERT INTO achievement.evidence (account_id, source, source_id, event_id, occurred_at, profile_safe)
VALUES (:account_id::uuid, :source, :source_id::uuid, :event_id::uuid, :occurred_at::timestamptz, :profile_safe);
