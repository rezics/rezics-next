WITH i AS MATERIALIZED (
  SELECT $1::integer route,$2::uuid collection,$3::integer account_route,$4::uuid account,
         $5::uuid round_id,$6::text ticket_digest,$7::uuid withdrawal_tx,$8::uuid tx
), locked AS MATERIALIZED (
  SELECT f.route,f.kind,f.owner_id,f.identity_writer_guard AS guard,f.xmin
  FROM library.native_source_fence f,i
  WHERE (f.route,f.kind,f.owner_id) IN ((i.route,'collection',i.collection),(i.account_route,'account',i.account))
  ORDER BY f.route,f.kind,f.owner_id FOR UPDATE OF f
), candidate AS MATERIALIZED (
  SELECT c.guard,c.xmin,c.guard->>'roundId'=i.round_id::text AND c.guard->>'ticketDigest'=i.ticket_digest AS exact
  FROM i
  JOIN locked c ON c.kind='collection'
  JOIN locked a ON a.kind='account' AND a.guard IS NOT DISTINCT FROM c.guard
  WHERE c.guard IS NULL OR c.xmin=a.xmin
), safe AS MATERIALIZED (
  SELECT c.guard IS NULL OR COALESCE(c.exact,false) AS clear
  FROM candidate c,i
  WHERE c.guard IS NULL OR EXISTS (
    SELECT 1 FROM semantic.identity_epoch_native_commit held
    JOIN core.partition own ON own.partition_no=held.partition_no AND own.epoch=held.epoch
      AND own.position>=held.position AND own.write_state='active' AND own.moved_to IS NULL
    WHERE held.partition_no=(i.route >> 4) AND held.transaction_id=(c.guard->>'transactionId')::uuid
      AND held.xmin=c.xmin AND held.purpose='library-private-follow-counts'
      AND held.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  )
), changed AS (
  -- Rewrite the two NULL guard tuples too. A delayed SERIALIZABLE installer
  -- with an older snapshot must conflict on the same fence rows.
  UPDATE library.native_source_fence f SET identity_writer_guard=NULL
  FROM locked l,safe s
  WHERE (f.route,f.kind,f.owner_id)=(l.route,l.kind,l.owner_id) AND s.clear
  RETURNING f.kind
)
INSERT INTO library.identity_scope_writer_round_release
  (route,collection_id,round_id,ticket_digest,withdrawal_transaction_id,transaction_id)
SELECT i.route,i.collection,i.round_id,i.ticket_digest,i.withdrawal_tx,n.transaction_id
FROM i,safe s,semantic.identity_epoch_native_commit n
WHERE (n.partition_no,n.transaction_id)=((i.route >> 4),i.tx)
  AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
  AND (NOT s.clear OR (SELECT count(*) FROM changed)=2)
RETURNING transaction_id;
