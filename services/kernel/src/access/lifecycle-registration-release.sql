-- The snapshot still shows an original even after the DELETE. Require its
-- actual removal. A new reservation can reuse the spelling and account.
WITH removed AS (
  DELETE FROM access.handle_claim
  WHERE route = :route AND normalized_handle = :handle AND account_id = :account_id
    AND reservation_id = :reservation_id AND hold_operation_id IS NULL
    AND hold_expected_handle IS NULL AND former_until IS NULL AND state IN ('pending', 'active')
  RETURNING reservation_id
)
INSERT INTO access.lifecycle_registration_retirement (route, reservation_id)
SELECT :route::integer, :reservation_id::uuid
WHERE EXISTS (SELECT 1 FROM removed)
   OR NOT EXISTS (
     SELECT 1 FROM access.handle_claim
     WHERE route = :route AND normalized_handle = :handle
       AND (reservation_id = :reservation_id OR (reservation_id IS NULL AND account_id = :account_id))
   )
ON CONFLICT (route, reservation_id) DO NOTHING
RETURNING reservation_id;
