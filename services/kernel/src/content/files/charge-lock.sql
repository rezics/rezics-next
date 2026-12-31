WITH policy AS MATERIALIZED (SELECT content.lock_charge_policy(:category::text))
SELECT r.serial_id::text AS serial_id
FROM policy CROSS JOIN content.file_resource r
WHERE r.route=:route::integer AND r.category=:category AND r.resource_id=:resource::uuid
  AND r.owner_kind='account' AND r.owner_id=:account::uuid
FOR UPDATE OF r;
