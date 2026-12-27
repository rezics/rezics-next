-- unbound: One terminal preparation checks the same 64 range keys as the
-- contributor scan. No visitor clears these ranges or writes the shared seal.
WITH ranges AS MATERIALIZED (
  SELECT homes.first_home,r.revision,r.sealed_revision
  FROM generate_series(0,4032,64) homes(first_home)
  CROSS JOIN LATERAL (
    SELECT revision,sealed_revision FROM semantic.facet_selection_revision
    WHERE (partition_no,property)=(homes.first_home,:property::text) LIMIT 1
  ) r
), snapshot AS MATERIALIZED (
  SELECT coalesce((SELECT sum(revision) FROM ranges),0) AS revisions,
    coalesce((SELECT revision FROM semantic.facet_selection_revision
      WHERE (partition_no,property)=(0,'')),0) AS reset_revision,
    contributor.route,contributor.subject_id
  FROM (SELECT 1) anchor
  LEFT JOIN LATERAL (
    SELECT s.route,s.subject_id FROM semantic.search_selected s
    WHERE s.active AND s.property=:property
      AND (s.route,s.subject_id)>(:after_route::integer,:after_id::uuid)
    ORDER BY s.route,s.subject_id LIMIT 1
  ) contributor ON TRUE
  WHERE NOT EXISTS (SELECT 1 FROM semantic.search_selection_state WHERE NOT ready)
), sealed AS (
  INSERT INTO semantic.facet_selection_seal AS seal(partition_no,property,generation,reset_revision)
  SELECT 0,:property,revisions+reset_revision,reset_revision FROM snapshot WHERE subject_id IS NULL
  ON CONFLICT (partition_no,property) DO UPDATE SET
    generation=EXCLUDED.generation,reset_revision=EXCLUDED.reset_revision
  WHERE seal.generation<=EXCLUDED.generation
  RETURNING property
), acknowledged AS (
  -- If a writer updated a range after our snapshot, its newer revision must
  -- stay visible through the partial index. A new range starts unacknowledged.
  UPDATE semantic.facet_selection_revision r SET sealed_revision=cut.revision
  FROM ranges cut CROSS JOIN sealed
  WHERE (r.partition_no,r.property)=(cut.first_home,sealed.property)
    AND cut.revision<>cut.sealed_revision AND r.revision=cut.revision
  RETURNING r.partition_no
)
SELECT (revisions+reset_revision)::text AS generation,route,subject_id::text AS subject
FROM snapshot WHERE subject_id IS NOT NULL OR EXISTS (SELECT 1 FROM sealed)
LIMIT 1;
