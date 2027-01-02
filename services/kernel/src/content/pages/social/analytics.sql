SELECT COALESCE(sum(comments), 0)::bigint AS comments
FROM content.page_engagement
WHERE route = :route::integer AND page_id = :page::uuid;
