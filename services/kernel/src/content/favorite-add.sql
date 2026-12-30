WITH written_at AS MATERIALIZED (SELECT clock_timestamp() AS at), added AS (
  INSERT INTO content.favorite(route, account_id, favorite_id, target_family, target_id, created_at, updated_at, ranked_at)
  SELECT :route::integer, :account_id::uuid, :favorite_id::uuid, :family::text, :target_id::uuid, at, at,
         GREATEST(at, :rank::nullable(timestamptz) + interval '1 microsecond')
  FROM written_at WHERE true
  ON CONFLICT (route, account_id, target_family, target_id) WHERE deleted_at IS NULL DO NOTHING
  RETURNING favorite_id
)
SELECT favorite_id FROM added LIMIT 1;
