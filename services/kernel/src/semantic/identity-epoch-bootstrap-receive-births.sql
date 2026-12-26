-- A bulk restore can retain the birth mapping and its gate without the
-- receiving group. Only the exact, untouched first head can fill that gap.
WITH receipt AS MATERIALIZED (
  SELECT p.partition_no,p.transaction_id,p.generation,o.epoch
  FROM core.partition o
  JOIN semantic.identity_epoch_bootstrap_page p USING (partition_no)
  JOIN semantic.identity_epoch_native_commit n USING (partition_no,transaction_id)
  WHERE p.partition_no=:partition_no::integer AND p.transaction_id=:transaction_id::uuid
    AND p.generation=:generation::bigint AND p.phase IN ('subjects','dirty') AND NOT p.acknowledged
    AND p.xmin=n.xmin AND n.purpose='bootstrap' AND n.epoch=:owner_epoch::integer AND n.position=:source_position::bigint
    AND o.write_state='active' AND o.epoch=n.epoch AND o.position>=n.position
  FOR UPDATE OF o,p
), retained AS MATERIALIZED (
  SELECT b.route,b.original,t.partition_no,t.epoch,t.generation
  FROM receipt t JOIN semantic.identity_epoch_bootstrap_row b USING (partition_no,transaction_id)
  WHERE b.route BETWEEN t.partition_no*16 AND t.partition_no*16+15
    AND b.present AND NOT b.closure_complete AND b.original=b.terminal AND b.source_revision=1
    AND b.previous_partition=t.partition_no AND b.previous_terminal=b.original
  ORDER BY b.route,b.original LIMIT 100 FOR UPDATE OF b
), eligible AS MATERIALIZED (
  SELECT b.*
  FROM retained b
  JOIN semantic.identity_epoch_dirty d ON (d.route,d.original)=(b.route,b.original)
  JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(b.route,b.original)
  JOIN semantic.subject s ON (s.route,s.subject_id)=(b.route,b.original)
  JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(b.route,b.original,1)
  JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(b.route,b.original,b.original)
  WHERE d.revision=1 AND d.captured_revision=0 AND m.source_revision=d.revision
    AND r.kind='create' AND r.xmin=s.xmin AND r.xmin=d.xmin AND r.xmin=m.xmin AND r.xmin=g.xmin
    AND r.recorded_transaction_id=s.recorded_transaction_id
    AND r.recorded_transaction_id=m.recorded_transaction_id AND r.recorded_transaction_id=g.recorded_transaction_id
    AND m.origin='creation' AND m.closure_state='legacy' AND m.epoch=1 AND m.owner_epoch=b.epoch
    AND m.closure_source_reservation IS NULL AND m.closure_ticket_reservation IS NULL
    AND m.closure_successor_ticket IS NULL AND m.closure_successor_original IS NULL
    AND m.closure_cancelled_successor IS FALSE AND m.closure_claim IS NULL AND m.closure_mutation_xid IS NULL
    AND m.terminal=b.original AND m.control_group=b.original AND m.control_partition=b.partition_no
    AND g.terminal=b.original AND g.epoch=m.epoch AND g.pending_job IS NULL AND g.pending_epoch IS NULL
    AND NOT EXISTS (SELECT 1 FROM semantic.revision r2
      WHERE (r2.route,r2.subject_id)=(b.route,b.original) AND r2.revision>1)
    AND NOT EXISTS (SELECT 1 FROM semantic.redirect x WHERE (x.route,x.subject_id)=(b.route,b.original))
    AND NOT EXISTS (SELECT 1 FROM semantic.merge_member x WHERE (x.route,x.subject_id)=(b.route,b.original))
    AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_group x
      WHERE (x.partition_no,x.terminal)=(b.partition_no,b.original))
  ORDER BY b.route,b.original FOR UPDATE OF d,m,g
), groups AS (
  -- No existing directory is replaced. Readiness still requires topology closure.
  INSERT INTO semantic.identity_epoch_group(partition_no,terminal,observed_count,owner_epoch)
  SELECT partition_no,original,1,epoch FROM eligible
  ON CONFLICT (partition_no,terminal) DO NOTHING
  RETURNING partition_no,terminal,generation
), received AS (
  INSERT INTO semantic.identity_epoch_original
    (partition_no,generation,original,terminal,source_partition,source_generation,present)
  SELECT g.partition_no,g.generation,e.original,g.terminal,e.partition_no,e.generation,true
  FROM groups g JOIN eligible e ON (g.partition_no,g.terminal)=(e.partition_no,e.original)
  RETURNING partition_no,original
)
-- The ordinary source ACK advances captured_revision and releases the page.
UPDATE semantic.identity_epoch_bootstrap_row b SET closure_complete=true
FROM received r
WHERE b.partition_no=:partition_no AND b.transaction_id=:transaction_id
  AND (b.partition_no,b.original)=(r.partition_no,r.original)
RETURNING b.original::text;
