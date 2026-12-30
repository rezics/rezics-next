SELECT mode, limit_bytes::text, limit_files FROM content.file_policy(:owner::uuid,:category::text);
