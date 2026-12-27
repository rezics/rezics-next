-- One actor-home snapshot after the executor's T. Keep the clocks even
-- when the account is missing, so admission can reject the missing actor.
WITH member AS NOT MATERIALIZED (SELECT :route::integer AS route, :account_id::uuid AS id)
SELECT a.route, a.account_id AS "accountId", a.kind, a.state, a.authn_fenced AS fenced,
       a.minimum_authn_epoch::text AS "minimumAuthnEpoch", a.operator_account_id AS "operatorAccountId",
       clock_timestamp()::text AS at, clock_timestamp()::text AS "databaseAt",
       (a.membership_inverse_complete IS TRUE AND NOT EXISTS (
         SELECT 1 FROM access.membership_inverse m
         WHERE m.route = member.route AND m.account_id = member.id
       )) AS "emptyInverse"
FROM member
LEFT JOIN access.account a ON a.route = member.route AND a.account_id = member.id
LIMIT 1;
