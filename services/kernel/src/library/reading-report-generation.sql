-- Sessions, Entries, Copies, day check-ins and owner feedback all invalidate this existing source.
SELECT generation::text AS generation
FROM library.native_source_fence
WHERE route=:route::integer AND kind='account' AND owner_id=:account_id::uuid
LIMIT 1;
