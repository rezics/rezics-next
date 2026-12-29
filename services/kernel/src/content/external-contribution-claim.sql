UPDATE content.external_contribution SET source_id=NULL, claimant_id=:account_id::uuid,claim_transaction_id=:transaction_id::uuid
WHERE route=:route::integer AND post_id=:post_id::uuid AND thread_id=:thread_id::uuid
 AND source_id=:source_id::uuid AND revision_id=:revision_id::uuid AND claimant_id IS NULL
RETURNING publisher_id,original_transaction_id;
