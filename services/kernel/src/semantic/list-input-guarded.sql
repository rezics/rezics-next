-- The home and header portions observe exactly one ordinary list transaction.
WITH list_input AS NOT MATERIALIZED (SELECT $1::int[] AS homes),
selected AS MATERIALIZED (
-- Reclamation can remove a retired directory row or its native receipt without advancing a live title revision.
WITH partitions AS MATERIALIZED (
  SELECT p.partition_no AS "partitionNo", p.node, p.write_state AS "writeState",
         p.moved_to AS "movedTo", p.epoch, p.position, r.revision::text
  FROM core.partition p
  LEFT JOIN semantic.title_input_home_revision r USING (partition_no)
  WHERE p.partition_no = ANY((SELECT homes FROM list_input)::int[])
), confirmation AS (
  SELECT NOT EXISTS (
    SELECT FROM jsonb_to_recordset($4::jsonb) h(home int, epoch int, revision text)
    LEFT JOIN partitions p ON p."partitionNo" = h.home
    WHERE p.revision IS DISTINCT FROM h.revision OR p.epoch IS DISTINCT FROM h.epoch
       OR p."writeState" IS DISTINCT FROM 'active'
  ) AND NOT EXISTS (
    SELECT FROM jsonb_to_recordset($5::jsonb) d(home int, generation uuid, original uuid, state text, registration uuid)
    LEFT JOIN LATERAL (
      SELECT closure_state, closure_registration_transaction, closure_registration_xid
      FROM semantic.identity_epoch_original
      WHERE (partition_no, generation, original) = (d.home, d.generation, d.original) LIMIT 1
    ) o ON true
    LEFT JOIN LATERAL (
      SELECT transaction_id FROM semantic.identity_epoch_native_commit
      WHERE (partition_no, transaction_id) = (d.home, o.closure_registration_transaction)
        AND xmin::text = o.closure_registration_xid LIMIT 1
    ) n ON true
    WHERE o.closure_state IS DISTINCT FROM d.state OR n.transaction_id IS DISTINCT FROM d.registration
  ) AS same
)
SELECT p.*, (SELECT same FROM confirmation) AS same FROM partitions p
), gate AS MATERIALIZED (
  SELECT count(*) = (SELECT count(DISTINCT n) FROM unnest((SELECT homes FROM list_input)::int[]) t(n))
         AND bool_and(h."writeState"='active') AND bool_and(h.same) AS usable FROM selected h
), home_rows AS MATERIALIZED (
  SELECT to_jsonb(h) || jsonb_build_object('position',h.position::text) AS v FROM selected h
), header_rows AS MATERIALIZED (
  SELECT to_jsonb(s) AS v FROM (
-- Exact original/terminal/related keys across covered homes. No display/history hydration.
SELECT s.subject_id::text AS id, s.type, s.visibility,
       s.security_revision::text AS security, s.current_release AS release,
       r.revision, basis.epoch AS source_epoch, basis.position::text AS source_position, redirect.target::text AS redirect, agent.account_id::text AS account
FROM unnest(CASE WHEN (SELECT usable FROM gate) THEN $2::integer[] ELSE '{}'::integer[] END,
            CASE WHEN (SELECT usable FROM gate) THEN $3::uuid[] ELSE '{}'::uuid[] END) wanted(route, id)
JOIN LATERAL (
  SELECT subject_id, type, visibility, security_revision, current_release
  FROM semantic.subject WHERE route=wanted.route AND subject_id=wanted.id LIMIT 1
) s ON true
LEFT JOIN LATERAL (
  SELECT revision, recorded_transaction_id FROM semantic.revision WHERE route=wanted.route AND subject_id=wanted.id
  ORDER BY revision DESC LIMIT 1
) r ON true
LEFT JOIN LATERAL (
  SELECT epoch, position FROM editorial.write_basis
  WHERE partition_no=(wanted.route / 16) AND transaction_id=r.recorded_transaction_id LIMIT 1
) basis ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect WHERE route=wanted.route AND subject_id=wanted.id
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
LEFT JOIN LATERAL (
  SELECT account_id FROM semantic.account_agent_subject
  WHERE route=wanted.route AND subject_id=wanted.id LIMIT 1
) agent ON true
ORDER BY wanted.id
  ) s
), size AS (
  SELECT coalesce((SELECT sum(octet_length(convert_to(v::text,'UTF8'))+2) FROM home_rows),0) +
         coalesce((SELECT sum(octet_length(convert_to(v::text,'UTF8'))+2) FROM header_rows),0) + 4 AS bytes
)
SELECT CASE WHEN bytes <= 65536 THEN
    coalesce((SELECT jsonb_agg(v) FROM home_rows),'[]'::jsonb) END AS homes,
  CASE WHEN bytes <= 65536 AND (SELECT usable FROM gate) THEN
    coalesce((SELECT jsonb_agg(v ORDER BY (v->>'id')::uuid) FROM header_rows),'[]'::jsonb) END AS headers,
  (SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
   FROM dbos.workflow_writer_fence_domain WHERE singleton) AS lineage
FROM size;
