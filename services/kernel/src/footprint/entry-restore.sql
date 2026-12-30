UPDATE footprint.entry
SET deletion_id=NULL, revision=least(revision::bigint+1,2147483647)::integer
WHERE route=:route::integer AND account_id=:account::uuid AND id=:id::uuid AND deletion_id=:deletion::uuid
RETURNING id;
