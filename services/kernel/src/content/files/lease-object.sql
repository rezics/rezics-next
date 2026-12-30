-- Exclusively fence a failed stage before issuing the provider request.
UPDATE content.file_object SET state='retired',due=statement_timestamp()+interval '2 minutes'
WHERE route=:route::integer AND id=:id::uuid AND due<=statement_timestamp()
RETURNING id;
