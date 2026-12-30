WITH done AS (
UPDATE library.shelf_maintenance SET mode='purged',run_id=NULL,initialized=false,ready=false,active_generation=NULL
WHERE route=:route::integer AND account_id=:account_id::uuid AND mode IN ('purging','purged')
RETURNING true AS closed
)
SELECT * FROM done LIMIT 1;
