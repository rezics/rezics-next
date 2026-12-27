SELECT collection_id::text || ':' || extract(epoch FROM created_at)::text AS incarnation,
       source_generation::text AS generation
FROM library.collection
WHERE route = :route::integer AND collection_id = :collection_id::uuid
  AND curator_account_id = :owner_account_id::uuid AND state = 'active'
  AND membership_kind = 'curated' AND builtin_kind IS NULL
FOR SHARE;
