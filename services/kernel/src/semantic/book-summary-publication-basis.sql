SELECT
  (SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
   FROM dbos.workflow_writer_fence_domain WHERE singleton) AS lineage,
  (SELECT jsonb_build_object('digest', digest, 'head', head)
   FROM semantic.definition_activation WHERE route = 0 ORDER BY head DESC LIMIT 1) AS release,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('partition', p.partition_no, 'epoch', p.epoch, 'revision', r.revision::text))
    FROM core.partition p
    LEFT JOIN semantic.title_input_home_revision r USING (partition_no)
    WHERE p.partition_no = ANY($1::integer[]) AND p.write_state = 'active'
  ), '[]'::jsonb) AS homes;
