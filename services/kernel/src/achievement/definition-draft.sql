-- unbound: exact immutable version insert with retry.
INSERT INTO achievement.definition (
  key, version, title, description, hidden, profile_eligible, inbox_eligible, approved_posts, adopted_corrections,
  starts_on, ends_on
)
VALUES (:key, :version::integer, :title, :description, :hidden, :profile_eligible, :inbox_eligible,
  :approved_posts::smallint, :adopted_corrections::smallint, :starts_on::nullable(text)::date, :ends_on::nullable(text)::date)
ON CONFLICT (key, version) DO NOTHING;
