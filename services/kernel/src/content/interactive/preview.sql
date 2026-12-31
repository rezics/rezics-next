SELECT p.package_version_id,p.output_bytes,p.output_key,p.output_sha256,p.script_hashes,p.style_hashes
FROM content.interactive_package p
WHERE p.route=:route::integer AND p.package_version_id=:id::uuid AND p.owner_id=:owner::uuid
  AND p.state='sealed' AND (p.expires_at IS NULL OR p.expires_at>statement_timestamp())
  AND p.manifest->>'version'='1'
  AND NOT EXISTS (SELECT 1 FROM content.interactive_submission b
                  WHERE b.route=p.route AND b.package_version_id=p.package_version_id AND b.state='suspended');
