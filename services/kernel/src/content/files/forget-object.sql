DELETE FROM content.file_object
WHERE route=:route::integer AND id=:id::uuid AND state='retired';
