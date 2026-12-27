-- Point only. Missing, retired and unfinished headers never enter reservation.
SELECT h.route, h.owner_account_id, h.collection_id, h.episode_id AS episode,
       h.progress_version::text AS version, h.result_count AS count, h.ordered_watermark AS watermark
FROM library.members_preparation h
JOIN library.members_preparation_owner o USING (route, owner_account_id)
WHERE h.route = :route::integer AND h.owner_account_id = :owner_account_id::uuid
  AND h.collection_id = :collection_id::uuid AND h.episode_id = :episode_id::uuid
  AND o.live_count BETWEEN 1 AND 32
  AND h.mode = 'ordered' AND h.state = 'live' AND h.complete AND h.source_exhausted
  AND h.failure_code IS NULL AND h.progress_version > 0
  AND h.checkpoint IS NULL AND h.ordered_reader IS NULL AND h.lease_id IS NULL AND h.lease_until IS NULL
  AND h.ordered_watermark IS NOT NULL AND h.ordered_watermark <> ''
  AND h.last_read_at > :at::timestamptz - interval '24 hours'
  AND h.reserved_incarnation = :incarnation::text AND h.reserved_generation = :generation::text
  AND h.basis_digest = :digest::bytea AND h.canonical_basis COLLATE "C" = :basis::text
  AND h.observation COLLATE "C" = :observation::text AND h.ordered_source COLLATE "C" = :source::text
LIMIT 1;
