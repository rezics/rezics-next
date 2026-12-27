INSERT INTO library.members_preparation
  (route, owner_account_id, collection_id, episode_id, mode, canonical_basis, basis_digest,
   reserved_incarnation, reserved_generation, ordered_source, observation, state, last_read_at, lease_id, lease_until)
SELECT :route::integer, :owner_account_id::uuid, :collection_id::uuid, :episode_id::uuid, 'ordered',
       :basis::text, :digest::bytea, :incarnation::text, :generation::text, :source::text, :observation::text,
       'live', :at::timestamptz, :lease::uuid, :until::timestamptz
WHERE :until::timestamptz > clock_timestamp()
ON CONFLICT DO NOTHING;
