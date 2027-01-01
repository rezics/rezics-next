-- unbound: exact Global work and account membership. Keep revocation ordered with approval.
SELECT role
FROM launcher.studio_member
WHERE account_id = :account_id::uuid AND subject_id = :subject_id::uuid AND publisher = :publisher::text
LIMIT 1 FOR SHARE;
