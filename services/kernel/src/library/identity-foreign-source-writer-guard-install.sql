-- unbound: the caller already holds both tuples through exact current Source receipt verification.
WITH expected AS MATERIALIZED (
  SELECT route,kind,owner_id,identity_writer_guard
  FROM library.native_source_fence
  WHERE (route,kind,owner_id) IN (($1,'collection',$2),($3,'account',$4))
  ORDER BY route,kind,owner_id
  FOR UPDATE
), available AS (
  SELECT count(*)=2 AND bool_and(identity_writer_guard IS NULL) AS open FROM expected
)
UPDATE library.native_source_fence f SET identity_writer_guard=$5::jsonb
FROM expected e,available a
WHERE (f.route,f.kind,f.owner_id)=(e.route,e.kind,e.owner_id) AND a.open
RETURNING f.kind;
