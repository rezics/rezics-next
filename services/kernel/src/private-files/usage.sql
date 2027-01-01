SELECT files, reserved_files, used_bytes, charged_bytes, reserved_bytes FROM content.file_usage
WHERE owner_kind='account' AND owner_id=:id::uuid AND category='save' AND stripe=0;
