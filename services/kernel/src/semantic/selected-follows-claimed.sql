UPDATE semantic.follows_scan SET proof = NULL, expires = now()
WHERE scan_id = :scan_id::uuid AND proof = :proof::text AND step = :step::text::bigint AND expires > now()
RETURNING scan_id::text AS id;
