-- A refusal suppresses a late delivery only for this exact native seal.
SELECT true AS sealed FROM core.history_seal
WHERE partition_no=:partition_no::integer AND account_route=:route::integer AND account_id=:voter_id::uuid
  AND barrier_id=:voter_id::uuid AND phase IN ('sealed','complete')
LIMIT 1 FOR SHARE;
