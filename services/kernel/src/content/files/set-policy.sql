SELECT content.set_file_policy(:account::nullable(uuid),:category::text,
  :expected::text,:defaultRevision::text,:mode::nullable(text),:bytes::nullable(text)::bigint,:files::nullable(integer));
