-- A fixed order prevents two overlapping long walks waiting for one another's lease.
UPDATE semantic.follows_scan SET proof = NULL, expires = now()
WHERE proof > :proof::text AND scan_id IN (
  SELECT scan_id FROM semantic.follows_vertex
  WHERE vertex = ANY(:vertices::uuid[]) AND scan_id IS NOT NULL
);
