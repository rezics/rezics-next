UPDATE semantic.follows_scan SET proof = NULL
WHERE proof = :proof::text AND expires <= now();
