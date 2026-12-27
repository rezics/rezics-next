UPDATE library.members_preparation
SET lease_id = :lease::uuid, lease_until = :until::timestamptz
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
  AND collection_id = :collection_id::uuid AND episode_id = :episode_id::uuid
  AND state = 'live' AND mode = 'ordered' AND NOT complete AND progress_version = :version::bigint
  AND (lease_id IS NULL OR lease_until <= clock_timestamp()) AND :until::timestamptz > clock_timestamp();
