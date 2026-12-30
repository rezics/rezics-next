INSERT INTO content.file_policy_rule(category,account_id,mode,limit_bytes,limit_files)
VALUES(:category::text,:account::nullable(uuid),:mode::text,:bytes::nullable(text)::bigint,:files::nullable(integer))
ON CONFLICT(category,account_id) DO UPDATE SET mode=EXCLUDED.mode,limit_bytes=EXCLUDED.limit_bytes,limit_files=EXCLUDED.limit_files;
