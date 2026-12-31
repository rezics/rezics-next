UPDATE content.interactive_package SET state='cancelled',output_key=NULL,
  script_hashes=NULL,style_hashes=NULL,manifest=NULL
WHERE route=:route::integer AND package_version_id=:id::uuid
  AND post_id IS NULL AND expires_at>statement_timestamp()
RETURNING package_version_id;
