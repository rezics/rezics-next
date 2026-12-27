-- unbound: One co-located snapshot seeks the ordered mutation suffix and route loss floors under a complete topology pin.
-- Only the opening barrier seals a prefix. A later overwrite can move a
-- previously relevant key past that barrier, so neither seek has an upper cut.
WITH selected AS NOT MATERIALIZED (
  (SELECT route,subject_id,stamp FROM semantic.collection_change
   WHERE :include_statements::boolean AND stamp>CAST(:since::text AS bigint)
   ORDER BY stamp LIMIT :max_keys::integer)
  UNION ALL
  (SELECT route,subject_id,base_stamp AS stamp FROM semantic.collection_change
   WHERE NOT :include_statements::boolean AND base_stamp>CAST(:since::text AS bigint)
   ORDER BY base_stamp LIMIT :max_keys::integer)
)
SELECT semantic.collection_change_lineage() AS lineage,
       d.truncated_at>CAST(:since::text AS bigint) OR
       CASE WHEN :include_statements::boolean THEN EXISTS (
         SELECT 1 FROM semantic.collection_change_reset WHERE stamp>CAST(:since::text AS bigint)
       ) ELSE EXISTS (
         SELECT 1 FROM semantic.collection_change_reset WHERE base_stamp>CAST(:since::text AS bigint)
       ) END AS reset,
       coalesce((SELECT jsonb_agg(jsonb_build_array(stamp::text,route,subject_id) ORDER BY stamp)
                 FROM selected),'[]'::jsonb) AS changes
FROM semantic.collection_change_domain d
WHERE d.partition_no=0;
