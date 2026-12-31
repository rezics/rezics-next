UPDATE content.interactive_object SET state='retired',due=statement_timestamp()+interval '2 minutes'
WHERE route=:route::integer AND object_id=:id::uuid AND due<=statement_timestamp()
RETURNING part_index;
