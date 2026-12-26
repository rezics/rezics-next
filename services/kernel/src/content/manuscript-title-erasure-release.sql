DELETE FROM content.manuscript_title_locator
WHERE route = :route::integer AND editor_id = :editor_id::uuid AND catalogue_id = :catalogue_id::uuid;
