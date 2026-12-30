SELECT kind, state, authn_fenced AS fenced, minimum_authn_epoch::text AS floor,
       operator_account_id AS "operatorId"
FROM access.account
WHERE route = :route AND account_id = :account_id
LIMIT 1 FOR SHARE NOWAIT;
