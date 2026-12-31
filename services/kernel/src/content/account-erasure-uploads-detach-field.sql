UPDATE content.authored_field
SET author_account_id=NULL
WHERE route=:route::integer AND id=:id::uuid AND author_account_id=:account_id::uuid
  AND availability=CASE WHEN :visible::boolean THEN 'available' ELSE 'erased' END
RETURNING id;
