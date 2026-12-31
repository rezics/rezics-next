SELECT scan_id::text AS id, step::text AS step
FROM semantic.follows_scan WHERE proof = :proof::text AND expires > now();
