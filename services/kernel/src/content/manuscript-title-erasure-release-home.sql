DELETE FROM content.manuscript_title_locator_home
WHERE route = :route::integer AND catalogue_id = :catalogue_id::uuid AND editor_partition = :editor_partition::integer;
