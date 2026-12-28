WITH saved AS (
  UPDATE library.reading_match SET seeking = :seeking::boolean, revision = revision + 1,
    listing_id = gen_random_uuid()
  WHERE route = :route::integer AND account_id = :account_id::uuid AND subject_id = :subject_id::uuid
    AND revision = :expected::text::bigint AND revision < 9223372036854775807 AND seeking <> :seeking::boolean
  RETURNING revision
)
SELECT revision::text AS revision FROM saved LIMIT 1;
