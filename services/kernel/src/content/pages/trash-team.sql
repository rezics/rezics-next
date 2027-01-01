UPDATE content.page_team SET deleted=:deleted::boolean
WHERE route=:route::integer AND page_id=:page::uuid;
