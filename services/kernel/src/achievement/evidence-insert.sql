-- unbound: exact Achievement evidence identity.
INSERT INTO achievement.evidence (
  account_id, source, source_id, event_id, occurred_at, profile_safe, publication_epoch, publication_position
)
VALUES (
  :account_id::uuid, :source, :source_id::uuid, :event_id::uuid, :occurred_at::timestamptz, :profile_safe,
  :publication_epoch::nullable(integer), :publication_position::nullable(bigint)
);
