SELECT coalesce(max(serial_id),0)::text AS through_id
FROM content.file_resource WHERE owner_kind='account' AND category=:category::text;
