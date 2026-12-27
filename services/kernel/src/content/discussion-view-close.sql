-- Do not reopen a partially consumed event after withdrawal of its source.
UPDATE content.publication_watch_notice_work
SET views_done = true
WHERE route = :route::integer AND source_id = :event_id::uuid AND NOT views_done;
