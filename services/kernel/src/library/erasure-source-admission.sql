-- A notebook can be supplied by a different owner. A terminal source must never
-- be reintroduced between the final inverse seek and its acknowledgement.
SELECT a.state='deleted' OR a.authn_fenced AS terminal
FROM access.account a
WHERE a.route=:route::integer AND a.account_id=:account_id::uuid
LIMIT 1 FOR SHARE;
