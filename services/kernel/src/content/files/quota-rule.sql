SELECT jsonb_build_object(
  'revision',p.revision::text,'defaultRevision',p.default_revision::text,'overridden',p.overridden,
  'effective',jsonb_build_object('mode',p.mode,'limitBytes',p.limit_bytes,'limitFiles',p.limit_files),
  'inherited',jsonb_build_object('mode',d.mode,'limitBytes',d.limit_bytes,'limitFiles',d.limit_files)
) AS item
FROM content.file_policy(:account::nullable(uuid),:category::text) p
CROSS JOIN content.file_policy(NULL,:category) d;
