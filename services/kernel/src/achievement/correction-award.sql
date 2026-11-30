-- unbound: exact award status under its account lock.
SELECT revoked FROM achievement.award WHERE account_id = :account_id::uuid AND key = :key;
