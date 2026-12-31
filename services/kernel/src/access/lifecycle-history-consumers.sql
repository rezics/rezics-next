-- Erasure discovery retires these native originals only after their actual
-- readers finish. Each role has its own leading index and may retain the copy.
SELECT NOT EXISTS (
    SELECT FROM access.erasure_continuation_role c WHERE c.account_id = :account_id::uuid
  ) AS "continuationsDone",
  NOT EXISTS (
    SELECT FROM access.operator_opening_receipt o WHERE o.operator_account_id = :account_id::uuid
  ) AND NOT EXISTS (
    SELECT FROM access.operator_opening_receipt o WHERE o.subject_account_id = :account_id::uuid
  ) AND NOT EXISTS (
    SELECT FROM access.operator_opening_receipt o WHERE o.acting_human_id = :account_id::uuid
  ) AND NOT EXISTS (
    SELECT FROM access.operator_opening_receipt o WHERE o.erasure_principal_id = :account_id::uuid
  ) AS "openingsDone",
  NOT EXISTS (
    SELECT FROM access.lifecycle_coordination c WHERE c.account_id = :account_id::uuid
  ) AND NOT EXISTS (
    SELECT FROM access.lifecycle_coordination c WHERE c.related_account_id = :account_id::uuid
  ) AS "reservationsDone";
