SELECT episode_id AS episode, canonical_basis AS basis, ordered_source AS source, observation,
       reserved_incarnation AS incarnation, reserved_generation AS generation,
       last_read_at <= :at::timestamptz - interval '24 hours' AS expired,
       progress_version::text AS version, checkpoint, ordered_reader AS reader, ordered_watermark AS watermark,
       complete, result_count AS count, lease_id AS lease,
       lease_until > clock_timestamp() AS leased
FROM library.members_preparation
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
  AND collection_id = :collection_id::uuid AND basis_digest = :digest::bytea
  AND state = 'live' AND mode = 'ordered'
LIMIT 1 FOR UPDATE;
