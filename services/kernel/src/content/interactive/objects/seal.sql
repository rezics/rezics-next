UPDATE content.interactive_package SET state='sealed',output_key=:output_key::text,
  script_hashes=:script_hashes::text[],style_hashes=:style_hashes::text[],manifest=:manifest::jsonb
WHERE route=:route::integer AND package_version_id=:id::uuid AND state='uploading'
  AND expires_at>statement_timestamp()
RETURNING package_version_id;
