-- Coverage-only catch-up never advances the source or touches LRU.
UPDATE library.members_preparation
SET ordered_watermark = :watermark::text, lease_id = NULL, lease_until = NULL
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
  AND collection_id = :collection_id::uuid AND episode_id = :episode_id::uuid
  AND mode = 'ordered' AND state = 'live' AND progress_version = :version::bigint
  AND ordered_watermark = :previous::text AND ordered_watermark <> :watermark::text
  AND ((complete AND :lease::nullable(uuid) IS NULL)
       OR (NOT complete AND lease_id = :lease::nullable(uuid) AND lease_until > clock_timestamp()));
