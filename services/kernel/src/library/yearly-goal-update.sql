UPDATE library.yearly_completion_goal
SET target = :target::nullable(integer), revision = revision + 1, changed_at = clock_timestamp()
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND year = :year::integer AND metric = :metric::text
  AND revision = :expected_revision::text::bigint AND revision < 9223372036854775807
  AND (target IS NOT NULL OR :target::nullable(integer) IS NOT NULL)
RETURNING target, revision::text AS revision;
