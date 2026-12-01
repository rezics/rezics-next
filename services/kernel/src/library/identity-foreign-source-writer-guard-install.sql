-- unbound: the caller already holds both tuples through exact current Source receipt verification.
WITH i AS MATERIALIZED (
  SELECT $1::integer route,$2::uuid collection,$3::integer account_route,$4::uuid account,$5::jsonb guard
), expected AS MATERIALIZED (
  SELECT f.route,f.kind,f.owner_id,f.identity_writer_guard
  FROM library.native_source_fence f,i
  WHERE (f.route,f.kind,f.owner_id) IN ((i.route,'collection',i.collection),(i.account_route,'account',i.account))
  ORDER BY f.route,f.kind,f.owner_id
  FOR UPDATE OF f
), available AS (
  SELECT count(*)=2 AND bool_and(identity_writer_guard IS NULL) AS open FROM expected
)
UPDATE library.native_source_fence f SET identity_writer_guard=i.guard
FROM i,expected e,available a
WHERE (f.route,f.kind,f.owner_id)=(e.route,e.kind,e.owner_id) AND a.open
  AND i.guard ?& ARRAY['roundId','ticketDigest']
  AND NOT EXISTS (
    SELECT 1 FROM library.identity_scope_writer_round_release closed
    WHERE (closed.route,closed.collection_id,closed.round_id,closed.ticket_digest)
      =(i.route,i.collection,(i.guard->>'roundId')::uuid,i.guard->>'ticketDigest')
  )
RETURNING f.kind;
