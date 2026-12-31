-- Compare the same credential floor and operator seen at admission, even when
-- the token epoch is newer. Keep that account version through receipt or commit.
SELECT minimum_authn_epoch::text AS "minimumAuthnEpoch", operator_account_id AS "operatorAccountId"
FROM access.account
WHERE route = :route AND account_id = :account_id AND kind = 'actor' AND state = 'active' AND NOT authn_fenced AND NOT main_automated
FOR SHARE;
