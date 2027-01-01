UPDATE content.page SET publication_version_id=:version_id::uuid
WHERE route=:route AND page_id=:page_id;
