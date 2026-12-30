SELECT retained_draft AS draft
FROM library.resource
WHERE route=:route::integer AND account_id=:account_id::uuid AND resource_id=:id::uuid
  AND deletion_id=:deletion_id::uuid AND draft IS NULL
LIMIT 1;
