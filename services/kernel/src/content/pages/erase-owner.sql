SELECT page_id FROM content.page
WHERE route=:route::integer AND owner_id=:account::uuid
ORDER BY page_id LIMIT 1 FOR UPDATE;
