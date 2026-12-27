-- The caller holds the complete structural cut and active curator lock.
INSERT INTO library.collection_title_index
  (route, collection_id, owner_account_id, generation, basis, build, state)
VALUES (:route::integer, :collection_id::uuid, :owner::uuid, :generation::uuid, :basis::text, :build::uuid, 'pending')
ON CONFLICT (route,collection_id) DO NOTHING;
