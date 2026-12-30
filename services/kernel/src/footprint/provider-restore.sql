UPDATE footprint.provider_total AS saved SET deletion_id=NULL
WHERE saved.route=:route::integer AND saved.account_id=:account::uuid
  AND saved.id=:id::uuid AND saved.deletion_id=:deletion::uuid
  AND NOT EXISTS (
    SELECT 1 FROM footprint.provider_total live
    WHERE live.route=saved.route AND live.account_id=saved.account_id AND live.deletion_id IS NULL
      AND live.provider=saved.provider AND live.source_account=saved.source_account
      AND live.external_title=saved.external_title AND live."window"=saved."window"
  )
RETURNING saved.id;
