DELETE FROM content.page
WHERE route=:route::integer AND page_id=:page::uuid AND owner_id=:account::uuid;
