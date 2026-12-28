WITH saved AS (
  INSERT INTO library.reading_match (route, account_id, subject_id, seeking, revision)
  VALUES (:route::integer, :account_id::uuid, :subject_id::uuid, true, 1)
  ON CONFLICT (route, account_id, subject_id) DO NOTHING
  RETURNING revision
)
SELECT revision::text AS revision FROM saved LIMIT 1;
