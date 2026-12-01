-- The receiver holds the current logical owner Source and the committed plan seal.
-- A raw effect is backed by the replacement reference; a retained OLD effect may
-- have only the predecessor reference because its original fact was removed.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS route, $2::uuid AS source_id, $3::uuid AS owner_id,
         $4::uuid AS working_generation, $5::uuid AS predecessor,
         $6::boolean AS raw, $7::uuid AS original, $8::uuid AS terminal,
         $9::smallint AS driver, $10::uuid AS fact_id, $11::integer AS partition_no,
         $12::uuid AS job_id, $13::bigint AS job_epoch, $14::text AS effect_key,
         $15::boolean AS label_absence
), working AS MATERIALIZED (
  SELECT g.generation, g.basis->>'digest' AS digest
  FROM input i JOIN library.canonical_source_generation g
    ON (g.route,g.collection_id,g.generation,g.logical_owner_id)=(i.route,i.source_id,i.working_generation,i.owner_id)
  WHERE g.state='working'
  FOR SHARE OF g
), predecessor AS MATERIALIZED (
  SELECT g.generation, COALESCE(g.serving_basis,g.basis)->>'digest' AS digest, g.state
  FROM input i JOIN library.canonical_source_generation g
    ON (g.route,g.collection_id,g.generation,g.logical_owner_id)=(i.route,i.source_id,i.predecessor,i.owner_id)
  WHERE g.state IN ('complete','abandoned')
  FOR SHARE OF g
), proof AS MATERIALIZED (
  SELECT CASE WHEN p.state='complete' THEN p.generation END AS ready_generation,
         CASE WHEN p.state='complete' THEN p.digest END AS ready_basis,
         w.generation AS working_generation, w.digest AS working_basis
  FROM input i CROSS JOIN working w LEFT JOIN predecessor p ON true
  LEFT JOIN LATERAL (
    SELECT true AS matched FROM library.canonical_source_reference r
      WHERE NOT i.label_absence
        AND (r.route,r.collection_id,r.generation,r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)
          = (i.route,i.source_id,CASE WHEN i.raw THEN w.generation ELSE p.generation END,
             i.terminal,i.original,i.driver,i.fact_id)
      FOR SHARE OF r
  ) serving_fact ON true
  LEFT JOIN LATERAL (
    SELECT true AS matched FROM library.identity_scope_label_absence n
      JOIN library.label_assignment a ON (a.route,a.account_id,a.subject_id,a.label_id)
                                         =(n.route,i.owner_id,n.stored_subject_id,n.label_id)
      WHERE i.raw AND i.label_absence AND i.driver=2
        AND (n.route,n.collection_id,n.generation,n.canonical_subject_id,n.stored_subject_id,n.label_id)
          = (i.route,i.source_id,w.generation,i.terminal,i.original,i.fact_id)
        AND a.assignment_id IS NULL AND a.deleted_at IS NOT NULL
      FOR SHARE OF n,a
  ) absent_fact ON true
  WHERE (i.predecessor IS NULL OR p.generation IS NOT NULL)
    AND COALESCE(serving_fact.matched,absent_fact.matched,false)
)
INSERT INTO library.identity_epoch_source_basis
  (partition_no,job_id,job_epoch,effect_key,source_route,source_id,owner_id,
   ready_generation,ready_basis,working_generation,working_basis)
SELECT i.partition_no,i.job_id,i.job_epoch,i.effect_key,i.route,i.source_id,i.owner_id,
       p.ready_generation,p.ready_basis,p.working_generation,p.working_basis
FROM input i CROSS JOIN proof p
RETURNING ready_generation::text,working_generation::text;
