SELECT kind, state, authn_fenced AS fenced, minimum_authn_epoch::text AS "minimumAuthnEpoch",
       CASE WHEN state <> 'deleted' THEN handle END AS handle,
       operator_account_id IS NOT NULL AS automated, transaction_id AS "transactionId"
FROM access.account
WHERE route = :route::integer AND account_id = :account_id::uuid;
