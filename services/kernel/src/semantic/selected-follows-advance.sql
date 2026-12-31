INSERT INTO semantic.follows_scan AS scan (proof, scan_id, step, expires)
SELECT :proof::text, :scan_id::uuid, :step::text::bigint + 1, now() + interval '10 minutes'
WHERE :step::text::bigint = 0 OR EXISTS (
  SELECT 1 FROM semantic.follows_scan
  WHERE scan_id = :scan_id::uuid AND proof = :proof::text AND step = :step::text::bigint AND expires > now()
)
ON CONFLICT (proof) DO UPDATE SET step = EXCLUDED.step, expires = EXCLUDED.expires
WHERE scan.scan_id = EXCLUDED.scan_id AND scan.step = :step::text::bigint AND scan.expires > now()
RETURNING scan_id::text AS id;
