WITH done AS (
DELETE FROM library.erasure_job
WHERE route=:route::integer AND account_id=:account_id::uuid AND attempt=:attempt::uuid
RETURNING true AS removed
)
SELECT * FROM done LIMIT 1;
