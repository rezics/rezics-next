SELECT category,files::integer,used_bytes::text AS bytes FROM content.file_contribution
WHERE contributor_id=:owner::uuid ORDER BY category;
