-- The deferred native Auth obligation producer checks the terminal row,
-- fence receipt and this transaction's xmin before the command can commit.
WITH erased_application_data AS (
  DELETE FROM application_data.namespace WHERE route = :route::integer AND account_id = :account_id::uuid
), erased_preferences AS (
  DELETE FROM access.account_preferences WHERE route = :route AND account_id = :account_id
)
INSERT INTO access.lifecycle_fence_receipt
    (route, account_id, receipt_id, minimum_authn_epoch, kind, prior_operator_account_id, transaction_id)
VALUES (:route, :account_id, :receipt_id::uuid, :floor::bigint,
        'tombstone', :prior_operator_id::nullable(uuid), :transaction_id::uuid);
