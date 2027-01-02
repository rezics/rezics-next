DELETE FROM content.page_team WHERE route=:route::integer AND page_id=:page::uuid AND role<>'owner';
