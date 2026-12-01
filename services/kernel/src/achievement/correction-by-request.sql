-- unbound: exact operator retry identity.
SELECT operator_id::text AS "operatorId", revoked, reason
FROM achievement.correction WHERE account_id = :account_id::uuid AND key = :key AND request_id = :request_id::uuid;
