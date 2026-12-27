UPDATE library.members_preparation
SET ordered_watermark = :watermark::text, last_read_at = GREATEST(last_read_at, :at::timestamptz)
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
  AND collection_id = :collection_id::uuid AND episode_id = :episode_id::uuid
  AND mode = 'ordered' AND state = 'live' AND complete AND source_exhausted
  AND progress_version = :version::bigint AND ordered_watermark = :previous::text;
