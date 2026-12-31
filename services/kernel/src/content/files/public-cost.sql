SELECT coalesce(sum(distribution_bytes),0)::text AS distribution,coalesce(sum(archive_bytes),0)::text AS archive
FROM content.file_public_cost;
