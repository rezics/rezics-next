-- Fence removed Subjects even if their original publication is still in transit.
WITH written AS (
  INSERT INTO content.hosted_catalogue_subject AS old
    (route, subject_id, catalogue_id, active, source_epoch, source_position)
  SELECT :route::integer, subject_id, :catalogue_id::uuid, refs.active,
         :source_epoch::integer, :source_position::bigint
  FROM unnest(:subject_ids::uuid[], :active::boolean[]) AS refs(subject_id,active)
  ORDER BY subject_id
  ON CONFLICT (route, subject_id, catalogue_id) DO UPDATE SET
    active=EXCLUDED.active, source_epoch=EXCLUDED.source_epoch, source_position=EXCLUDED.source_position
  WHERE (old.source_epoch, old.source_position) < (EXCLUDED.source_epoch, EXCLUDED.source_position)
  RETURNING subject_id
)
SELECT subject_id FROM written;
