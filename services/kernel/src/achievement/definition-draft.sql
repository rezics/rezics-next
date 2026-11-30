-- unbound: exact immutable version insert with retry.
INSERT INTO achievement.definition (
  key, version, title, description, hidden, profile_eligible, inbox_eligible, approved_posts, adopted_corrections
)
VALUES (:key, :version::integer, :title, :description, :hidden, :profile_eligible, :inbox_eligible,
  :approved_posts::smallint, :adopted_corrections::smallint)
ON CONFLICT (key, version) DO NOTHING;
