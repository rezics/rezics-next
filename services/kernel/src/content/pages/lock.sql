SELECT owner_id FROM content.page WHERE route=:route::integer AND page_id=:page::uuid FOR UPDATE;
