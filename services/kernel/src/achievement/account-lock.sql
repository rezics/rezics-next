-- unbound: exact Achievement account key shared by award and correction.
SELECT account_id FROM achievement.account WHERE account_id = :account_id::uuid FOR UPDATE;
