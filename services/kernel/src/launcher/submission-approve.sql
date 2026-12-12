-- unbound: one Global author/package approval, followed by one immutable namespace claim.
WITH approved AS (
    DELETE FROM launcher.submission
    WHERE account_id = :account_id::uuid AND package_id = :package_id::text AND digest = :digest::text
      AND submitted_at > :at::timestamptz - interval '7 days'
    RETURNING account_id
), claimed AS (
    INSERT INTO launcher.publisher AS p (namespace, account_id, publisher, public_key)
    SELECT :namespace::text, account_id, :publisher::text, :public_key::text FROM approved
    ON CONFLICT (namespace) DO UPDATE SET public_key = EXCLUDED.public_key
    WHERE (p.account_id, p.publisher, p.public_key) = (EXCLUDED.account_id, EXCLUDED.publisher, EXCLUDED.public_key)
    RETURNING namespace
)
SELECT EXISTS (SELECT 1 FROM claimed) AS accepted;
