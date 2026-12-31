DELETE FROM content.interactive_object
WHERE route=:route::integer AND object_id=:id::uuid AND state='retired';
